import * as vscode from 'vscode';
import * as fs from 'fs';
import { TocTreeProvider, TreeElement, getFolderPathFromElement } from './tocTreeProvider';
import { findDocsRoot } from './tocModel';

let provider: TocTreeProvider | undefined;
let treeView: vscode.TreeView<TreeElement> | undefined;

async function callHelper(commandId: string, folderPath: string | undefined): Promise<void> {
  if (!folderPath) {
    vscode.window.showWarningMessage(
      'Не удалось определить папку секции для этой ноды.'
    );
    return;
  }
  if (!fs.existsSync(folderPath)) {
    vscode.window.showWarningMessage(`Папка не найдена: ${folderPath}`);
    return;
  }

  const uri = vscode.Uri.file(folderPath);

  try {
    await vscode.commands.executeCommand(commandId, uri);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/command .* not found/i.test(msg) || /not found/i.test(msg)) {
      vscode.window.showErrorMessage(
        `Команда «${commandId}» недоступна. Установите и включите расширение Diplodoc Helper.`
      );
    } else {
      vscode.window.showErrorMessage(`Ошибка «${commandId}»: ${msg}`);
    }
  }
}

function folderFromArgs(element?: TreeElement): string | undefined {
  return getFolderPathFromElement(element);
}

function updateTreeViewTitle(): void {
  if (!treeView || !provider) {
    return;
  }
  // Подпись режима в заголовке панели
  treeView.title =
    provider.viewMode === 'list'
      ? 'Документация (список)'
      : 'Документация (дерево)';
}

export function activate(context: vscode.ExtensionContext) {
  const workspaceRoot =
    vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders.length > 0
      ? vscode.workspace.workspaceFolders[0].uri.fsPath
      : undefined;

  provider = new TocTreeProvider(workspaceRoot);

  // Начальный контекст для when-clause иконок
  vscode.commands.executeCommand('setContext', 'diplodocTocTree.viewMode', 'tree');

  treeView = vscode.window.createTreeView('diplodocTocTree', {
    treeDataProvider: provider,
    // Collapse All имеет смысл только в режиме дерева;
    // в списке ноды без шевронов — кнопка просто ничего не делает.
    showCollapseAll: true,
  });
  context.subscriptions.push(treeView);
  updateTreeViewTitle();

  // ─── Обновить всё ─────────────────────────────────────────────────────
  context.subscriptions.push(
    vscode.commands.registerCommand('diplodocTocTree.refresh', () => {
      provider?.refresh();
    })
  );

  // ─── Переключатель Дерево ↔ Список ────────────────────────────────────
  const applyMode = (mode: 'tree' | 'list') => {
    if (!provider) return;
    provider.setViewMode(mode);
    updateTreeViewTitle();
    vscode.window.setStatusBarMessage(
      mode === 'list'
        ? 'TOC: режим списка (все разделы видны)'
        : 'TOC: режим дерева',
      2500
    );
  };

  context.subscriptions.push(
    vscode.commands.registerCommand('diplodocTocTree.showAsList', () => applyMode('list'))
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('diplodocTocTree.showAsTree', () => applyMode('tree'))
  );

  context.subscriptions.push(
    vscode.commands.registerCommand(
      'diplodocTocTree.refreshNode',
      (element?: TreeElement) => {
        provider?.refresh();
        if (element) {
          provider?.refreshNode(element);
        }
      }
    )
  );

  context.subscriptions.push(
    vscode.commands.registerCommand(
      'diplodocTocTree.openFile',
      async (filePath: string) => {
        if (!filePath || !fs.existsSync(filePath)) {
          vscode.window.showWarningMessage(`Файл не найден: ${filePath}`);
          return;
        }
        const uri = vscode.Uri.file(filePath);

        for (const group of vscode.window.tabGroups.all) {
          for (const tab of group.tabs) {
            if (
              tab.input instanceof vscode.TabInputText &&
              tab.input.uri.fsPath === filePath
            ) {
              await vscode.window.showTextDocument(uri, {
                viewColumn: group.viewColumn,
                preview: false,
              });
              return;
            }
          }
        }

        await vscode.window.showTextDocument(uri, { preview: false });
      }
    )
  );

  // ─── Обёртки → diplodoc-helper ────────────────────────────────────────
  const helperWrappers: Array<{ id: string; helperCmd: string }> = [
    { id: 'diplodocTocTree.createSection', helperCmd: 'diplodoc-helper.createSection' },
    { id: 'diplodocTocTree.deleteSection', helperCmd: 'diplodoc-helper.smart.delete' },
    { id: 'diplodocTocTree.renameSection', helperCmd: 'diplodoc-helper.renameSection' },
    { id: 'diplodocTocTree.moveSection', helperCmd: 'diplodoc-helper.moveSection' },
    { id: 'diplodocTocTree.copyLink', helperCmd: 'diplodoc-helper.copyLink' },
  ];

  for (const w of helperWrappers) {
    context.subscriptions.push(
      vscode.commands.registerCommand(w.id, async (element?: TreeElement) => {
        const folder = folderFromArgs(element);
        await callHelper(w.helperCmd, folder);
        provider?.refresh();
      })
    );
  }

  // ─── Watcher ──────────────────────────────────────────────────────────
  if (workspaceRoot) {
    const docsRoot = findDocsRoot(workspaceRoot);
    if (docsRoot) {
      const watcher = vscode.workspace.createFileSystemWatcher(
        new vscode.RelativePattern(docsRoot, '**/{toc.yaml,.yfm,toc-*.yaml}')
      );
      const refresh = () => provider?.refresh();
      watcher.onDidChange(refresh);
      watcher.onDidCreate(refresh);
      watcher.onDidDelete(refresh);
      context.subscriptions.push(watcher);
    }
  }

  console.log('[diplodoc-toc-tree] activated');
}

export function deactivate() {
  provider = undefined;
  treeView = undefined;
}
