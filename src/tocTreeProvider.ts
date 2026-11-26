import * as vscode from 'vscode';
import { buildProjectModel, LangRoot, ProjectRoots, TocNodeData } from './tocModel';

export type ViewMode = 'tree' | 'list';

export type TreeElement = LangRootElement | TocElement;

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
    /** Глубина для режима списка (0 = сразу под языком) */
    public readonly depth: number = 0
  ) { }

  get folderPath(): string | undefined {
    return this.data.folderPath;
  }
}

export class TocTreeProvider implements vscode.TreeDataProvider<TreeElement> {
  private _onDidChangeTreeData = new vscode.EventEmitter<
    TreeElement | TreeElement[] | undefined | null | void
  >();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  private model: ProjectRoots | undefined;
  private _viewMode: ViewMode = 'tree';

  constructor(private workspaceRoot: string | undefined) {
    this.reload();
  }

  get viewMode(): ViewMode {
    return this._viewMode;
  }

  setViewMode(mode: ViewMode): void {
    if (this._viewMode === mode) {
      return;
    }
    this._viewMode = mode;
    // Контекст для when-clause иконок в title
    vscode.commands.executeCommand(
      'setContext',
      'diplodocTocTree.viewMode',
      mode
    );
    this._onDidChangeTreeData.fire();
  }

  toggleViewMode(): ViewMode {
    const next: ViewMode = this._viewMode === 'tree' ? 'list' : 'tree';
    this.setViewMode(next);
    return next;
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
      //PY
      //item.resourceUri = vscode.Uri.file(element.data.langDir);
      return item;
    }

    const hasChildren = element.data.children.length > 0;

    // В режиме списка шевронов нет — всё «развернуто» за счёт плоского списка
    let collapsible: vscode.TreeItemCollapsibleState;
    if (this._viewMode === 'list') {
      collapsible = vscode.TreeItemCollapsibleState.None;
    } else {
      collapsible = hasChildren
        ? vscode.TreeItemCollapsibleState.Collapsed
        : vscode.TreeItemCollapsibleState.None;
    }

    // Отступ только в режиме списка
    const label =
      this._viewMode === 'list'
        ? formatListLabel(element.data.name, element.depth)
        : element.data.name;

    const item = new vscode.TreeItem(label, collapsible);
    item.contextValue = 'tocSection';//hasChildren ? 'tocSection' : 'tocArticle';
    item.tooltip = [
      element.data.name,
      element.data.folderPath ? `📁 ${element.data.folderPath}` : '',
      element.data.filePath ? `📄 ${element.data.filePath}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    if (element.data.folderPath) {
      //PY
      //item.resourceUri = vscode.Uri.file(element.data.folderPath);
    }

    if (element.data.hidden) {
      item.description = '(скрыто)';
      item.iconPath = new vscode.ThemeIcon('eye-closed');
    } else if (hasChildren) {
      // item.iconPath = new vscode.ThemeIcon('folder');
    } else {
      // item.iconPath = new vscode.ThemeIcon('output');
    }

    if (element.data.filePath) {
      item.command = {
        command: 'diplodocTocTree.openFile',
        title: 'Открыть',
        arguments: [element.data.filePath],
      };
    }

    return item;
  }

  getChildren(element?: TreeElement): TreeElement[] {
    if (!this.model) {
      return [];
    }

    // ─── Режим СПИСОК: плоский DFS ─────────────────────────────────────
    if (this._viewMode === 'list') {
      if (!element) {
        // Корень: языки + сразу все их потомки плоско
        const result: TreeElement[] = [];
        for (const root of this.model.roots) {
          result.push(new LangRootElement(root));
          flattenToc(root.children, root.lang, 0, result);
        }
        return result;
      }
      // У плоских элементов детей в API нет (все уже на верхнем уровне)
      return [];
    }

    // ─── Режим ДЕРЕВО ──────────────────────────────────────────────────
    if (!element) {
      return this.model.roots.map((r) => new LangRootElement(r));
    }

    if (element.kind === 'lang') {
      return element.data.children.map((c) => new TocElement(c, element.data.lang, 0));
    }

    return element.data.children.map(
      (c) => new TocElement(c, element.lang, element.depth + 1)
    );
  }
}

/** Рекурсивно добавляет все ноды в плоский список с depth */
function flattenToc(
  nodes: TocNodeData[],
  lang: string,
  depth: number,
  out: TreeElement[]
): void {
  for (const n of nodes) {
    out.push(new TocElement(n, lang, depth));
    if (n.children.length > 0) {
      flattenToc(n.children, lang, depth + 1, out);
    }
  }
}

/** Визуальный отступ для режима списка */
function formatListLabel(name: string, depth: number): string {
  if (depth <= 0) {
    return name;
  }
  // Неразрывные пробелы + маркер уровня (читается техписом как «вложенность»)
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
  return element.folderPath;
}
