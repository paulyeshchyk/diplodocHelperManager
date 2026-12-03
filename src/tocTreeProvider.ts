import * as path from 'path';
import * as vscode from 'vscode';
import {
  buildProjectModel,
  LangRoot,
  listDirAssets,
  listSectionAssets,
  ProjectRoots,
  resolveAssetAlias,
  TocNodeData,
} from './tocModel';

export type ViewMode = 'tree' | 'list';

export type TreeElement = LangRootElement | TocElement | FsElement;


export type AssetDisplayMode = 'alias' | 'name';

export class LangRootElement {
  readonly kind = 'lang' as const;
  constructor(public readonly data: LangRoot) { }
  get folderPath(): string {
    return this.data.langDir;
  }
}

export class TocElement {
  readonly kind = 'toc' as const;
  constructor(
    public readonly data: TocNodeData,
    public readonly lang: string,
    public readonly depth: number = 0
  ) { }
  get folderPath(): string | undefined {
    return this.data.folderPath;
  }
}

/** Файл или папка-артефакт под секцией (картинки и т.п.) */
export class FsElement {
  readonly kind = 'fs' as const;
  constructor(
    public readonly name: string,
    public readonly fullPath: string,
    public readonly isDirectory: boolean,
    public readonly depth: number = 0
  ) { }
}

export type AssetLabelMode = 'alias' | 'name';

export class TocTreeProvider implements vscode.TreeDataProvider<TreeElement> {
  private _onDidChangeTreeData = new vscode.EventEmitter<
    TreeElement | TreeElement[] | undefined | null | void
  >();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  private model: ProjectRoots | undefined;
  private _viewMode: ViewMode = 'tree';

  private sortAssetsForDisplay(elements: FsElement[]): FsElement[] {
    if (this._assetDisplayMode !== 'alias') {
      return elements;
    }

    const getSortKey = (el: FsElement): string => {
      if (el.isDirectory) {
        return el.name;
      }
      const alias = resolveAssetAlias(this.model?.assetAliases, el.fullPath, el.name);
      return alias ?? el.name;
    };

    return [...elements].sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) {
        return a.isDirectory ? -1 : 1;
      }
      return getSortKey(a).localeCompare(getSortKey(b), 'ru', { sensitivity: 'base' });
    });
  }


  /** folderPath секций, у которых включён показ артефактов */
  private assetsExpanded = new Set<string>();

  constructor(private workspaceRoot: string | undefined) {
    this.reload();
  }

  private _assetDisplayMode: AssetDisplayMode = 'alias';

  get assetDisplayMode(): AssetDisplayMode {
    return this._assetDisplayMode;
  }

  setAssetDisplayMode(mode: AssetDisplayMode): void {
    if (this._assetDisplayMode === mode) {
      return;
    }
    this._assetDisplayMode = mode;
    vscode.commands.executeCommand(
      'setContext',
      'diplodochelpermanager.assetDisplayMode',
      mode
    );
    this._onDidChangeTreeData.fire(undefined);
  }

  toggleAssetDisplayMode(): AssetDisplayMode {
    const next: AssetDisplayMode = this._assetDisplayMode === 'alias' ? 'name' : 'alias';
    this.setAssetDisplayMode(next);
    return next;
  }

  get viewMode(): ViewMode {
    return this._viewMode;
  }

  setViewMode(mode: ViewMode): void {
    if (this._viewMode === mode) {
      return;
    }
    this._viewMode = mode;
    vscode.commands.executeCommand('setContext', 'diplodochelpermanager.viewMode', mode);
    this._onDidChangeTreeData.fire();
  }

  toggleViewMode(): ViewMode {
    const next: ViewMode = this._viewMode === 'tree' ? 'list' : 'tree';
    this.setViewMode(next);
    return next;
  }

  isAssetsShown(folderPath: string | undefined): boolean {
    if (!folderPath) {
      return false;
    }
    return this.assetsExpanded.has(path.normalize(folderPath));
  }

  toggleAssets(folderPath: string | undefined): void {
    if (!folderPath) {
      return;
    }
    const key = path.normalize(folderPath);
    if (this.assetsExpanded.has(key)) {
      this.assetsExpanded.delete(key);
    } else {
      this.assetsExpanded.add(key);
    }
    this._onDidChangeTreeData.fire();
  }

  refresh(): void {
    this.reload();
    this._onDidChangeTreeData.fire();
  }

  refreshNode(element?: TreeElement): void {
    if (element) {
      this._onDidChangeTreeData.fire(element);
    } else {
      this.refresh();
    }
  }

  private reload(): void {
    if (!this.workspaceRoot) {
      this.model = undefined;
      return;
    }
    this.model = buildProjectModel(this.workspaceRoot);
  }

  getModel(): ProjectRoots | undefined {
    return this.model;
  }

  getTreeItem(element: TreeElement): vscode.TreeItem {
    if (element.kind === 'lang') {
      const collapsible =
        this._viewMode === 'list'
          ? vscode.TreeItemCollapsibleState.None
          : vscode.TreeItemCollapsibleState.Expanded;
      const item = new vscode.TreeItem(element.data.lang, collapsible);
      item.contextValue = 'langRoot';
      item.iconPath = new vscode.ThemeIcon('globe');
      item.tooltip = element.data.langDir;
      return item;
    }

    if (element.kind === 'fs') {
      const alias =
        !element.isDirectory && this._assetDisplayMode === 'alias'
          ? resolveAssetAlias(this.model?.assetAliases, element.fullPath, element.name)
          : undefined;

      const displayName = alias ?? element.name;
      const label =
        this._viewMode === 'list'
          ? formatListLabel(displayName, element.depth)
          : displayName;

      const collapsible = element.isDirectory
        ? this._viewMode === 'list'
          ? vscode.TreeItemCollapsibleState.None
          : vscode.TreeItemCollapsibleState.Collapsed
        : vscode.TreeItemCollapsibleState.None;

      const item = new vscode.TreeItem(label, collapsible);
      item.contextValue = element.isDirectory ? 'fsFolder' : 'fsFile';
      item.iconPath = element.isDirectory
        ? new vscode.ThemeIcon('file-directory')
        : new vscode.ThemeIcon('file');

      if (alias) {
        item.description = element.name;
        item.tooltip = `${alias}\nФайл: ${element.name}\nПуть: ${element.fullPath}`;
      } else {
        item.tooltip = element.fullPath;
      }

      if (!element.isDirectory) {
        item.command = {
          command: 'diplodochelpermanager.openFile',
          title: 'Открыть',
          arguments: [element.fullPath],
        };
      }
      return item;
    }

    // toc node
    const hasTocChildren = element.data.children.length > 0;
    const showAssets = this.isAssetsShown(element.data.folderPath);
    const hasChildren =
      this._viewMode === 'list'
        ? false // в списке дети уже «разложены» на верхнем уровне
        : hasTocChildren || showAssets;

    let collapsible: vscode.TreeItemCollapsibleState;
    if (this._viewMode === 'list') {
      collapsible = vscode.TreeItemCollapsibleState.None;
    } else {
      collapsible = hasChildren
        ? vscode.TreeItemCollapsibleState.Collapsed
        : vscode.TreeItemCollapsibleState.None;
    }

    const label =
      this._viewMode === 'list'
        ? formatListLabel(element.data.name, element.depth)
        : element.data.name;

    const item = new vscode.TreeItem(label, collapsible);

    // contextValue: учитываем, показаны ли артефакты (для пункта меню)
    const baseCtx = hasTocChildren ? 'tocSection' : 'tocArticle';
    item.contextValue = showAssets ? `${baseCtx}+assetsOn` : `${baseCtx}+assetsOff`;

    const tips: string[] = [element.data.name];
    if (element.data.editorOpenMissing) {
      tips.push('⚠ Файл подмены (editor.open) не найден');
      if (element.data.editorOpenPath) {
        tips.push(`ожидался: ${element.data.editorOpenPath}`);
      }
    } else if (element.data.editorOpenPath && element.data.filePath === element.data.editorOpenPath) {
      tips.push(`открывается: ${element.data.editorOpenPath}`);
    }
    if (element.data.folderPath) {
      tips.push(`📁 ${element.data.folderPath}`);
    }
    if (element.data.primaryFilePath) {
      tips.push(`📄 ${element.data.primaryFilePath}`);
    }
    item.tooltip = tips.join('\n');

    if (showAssets) {
      // Режим артефактов: заметно, что подглавы скрыты намеренно
      // item.description = '🖼 артефакты';
      item.iconPath = new vscode.ThemeIcon(
        'file-media',
        new vscode.ThemeColor('charts.red')
      );
      // TreeItem не умеет bold/color для label — маркер в начале имени
      item.label =
        this._viewMode === 'list'
          ? formatListLabel(`● ${element.data.name}`, element.depth)
          : `● ${element.data.name}`;
    } else if (element.data.editorOpenMissing) {
      item.description = '⚠ нет подмены';
      item.iconPath = new vscode.ThemeIcon('warning');
    } else if (element.data.hidden) {
      item.description = '(скрыто на сайте)';
      item.iconPath = new vscode.ThemeIcon('eye-closed');
    } else if (element.data.editorOpenPath && !element.data.editorOpenMissing) {
      item.iconPath = new vscode.ThemeIcon('symbol-file');
    } else if (hasTocChildren) {
      item.iconPath = new vscode.ThemeIcon('folder');
    } else {
      item.iconPath = new vscode.ThemeIcon('markdown');
    }

    const openTarget =
      element.data.filePath || element.data.primaryFilePath;
    if (openTarget) {
      item.command = {
        command: 'diplodochelpermanager.openFile',
        title: 'Открыть',
        arguments: [openTarget],
      };
    }

    return item;
  }

  getChildren(element?: TreeElement): TreeElement[] {
    if (!this.model) {
      return [];
    }

    // ─── LIST mode ─────────────────────────────────────────────────────
    if (this._viewMode === 'list') {
      if (!element) {
        const result: TreeElement[] = [];
        for (const root of this.model.roots) {
          result.push(new LangRootElement(root));
          this.flattenTocWithAssets(root.children, root.lang, 0, result);
        }
        return result;
      }
      // fs-папки в list: тоже плоско не раскрываем через getChildren —
      // flatten уже положил файлы; для вложенных asset-папок можно
      // оставить пусто (упростим: в list assets только 1 уровень под секцией)
      return [];
    }

    // ─── TREE mode ─────────────────────────────────────────────────────
    if (!element) {
      return this.model.roots.map((r) => new LangRootElement(r));
    }

    if (element.kind === 'lang') {
      return element.data.children.map((c) => new TocElement(c, element.data.lang, 0));
    }

    if (element.kind === 'fs') {
      if (!element.isDirectory) {
        return [];
      }
      const l = listDirAssets(element.fullPath).map(
        (a) => new FsElement(a.name, a.fullPath, a.isDirectory, element.depth + 1)
      );
      return this.sortAssetsForDisplay(l);
    }

    // toc element
    // Режим артефактов: только файлы/папки-артефакты, без подглав
    if (this.isAssetsShown(element.data.folderPath) && element.data.folderPath) {
      const childFolders = new Set(
        element.data.children
          .map((c) => c.folderPath)
          .filter((p): p is string => !!p)
          .map((p) => path.normalize(p))
      );
      const assets = listSectionAssets(element.data.folderPath, childFolders);
      const l = assets.map(
        (a) => new FsElement(a.name, a.fullPath, a.isDirectory, element.depth + 1)
      );
      return this.sortAssetsForDisplay(l);
    }

    return element.data.children.map(
      (c) => new TocElement(c, element.lang, element.depth + 1)
    );
  }

  private flattenTocWithAssets(
    nodes: TocNodeData[],
    lang: string,
    depth: number,
    out: TreeElement[]
  ): void {
    for (const n of nodes) {
      out.push(new TocElement(n, lang, depth));
      if (this.isAssetsShown(n.folderPath) && n.folderPath) {
        // Режим артефактов: подглавы не показываем, только файлы/папки
        const childFolders = new Set(
          n.children
            .map((c) => c.folderPath)
            .filter((p): p is string => !!p)
            .map((p) => path.normalize(p))
        );
        const assets = listSectionAssets(n.folderPath, childFolders);
        for (const a of assets) {
          out.push(new FsElement(a.name, a.fullPath, a.isDirectory, depth + 1));
          if (a.isDirectory) {
            for (const nested of listDirAssets(a.fullPath)) {
              out.push(
                new FsElement(nested.name, nested.fullPath, nested.isDirectory, depth + 2)
              );
            }
          }
        }
      } else if (n.children.length > 0) {
        this.flattenTocWithAssets(n.children, lang, depth + 1, out);
      }
    }
  }
}

function formatListLabel(name: string, depth: number): string {
  if (depth <= 0) {
    return name;
  }
  const indent = '\u00A0\u00A0'.repeat(depth);
  const marker = '\u0020';//depth === 1 ? '▸ ' : '· ';
  return `${indent}${marker}${name}`;
}

export function getFolderPathFromElement(element: TreeElement | undefined): string | undefined {
  if (!element) {
    return undefined;
  }
  if (element.kind === 'lang') {
    return element.folderPath;
  }
  if (element.kind === 'toc') {
    return element.folderPath;
  }
  if (element.kind === 'fs' && element.isDirectory) {
    return element.fullPath;
  }
  return undefined;
}
