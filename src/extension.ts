import * as vscode from 'vscode';
import * as fs from 'fs';
import {
  TocTreeProvider,
  TreeElement,
  TocElement,
  getFolderPathFromElement,
} from './tocTreeProvider';
import { findDocsRoot } from './tocModel';

let provider: TocTreeProvider | undefined;
let treeView: vscode.TreeView<TreeElement> | undefined;

async function callHelper(commandId: string, folderPath: string | undefined): Promise<void> {
  if (!folderPath) {
    vscode.window.showWarningMessage('Не удалось определить папку секции для этой ноды.');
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
        `Команда «${commandId}» недоступна. Установите расширение Diplodoc Helper.`
      );
    } else {
      vscode.window.showErrorMessage(`Ошибка «${commandId}»: ${msg}`);
    }
  }
}

function updateTreeViewTitle(): void {
  if (!treeView || !provider) {
    return;
  }
  treeView.title =
    provider.viewMode === 'list' ? 'Документация (список)' : 'Документация (дерево)';
}

export function activate(context: vscode.ExtensionContext) {
  const workspaceRoot =
    vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders.length > 0
      ? vscode.workspace.workspaceFolders[0].uri.fsPath
      : undefined;

  provider = new TocTreeProvider(workspaceRoot);
  vscode.commands.executeCommand('setContext', 'diplodocTocTree.viewMode', 'tree');

  treeView = vscode.window.createTreeView('diplodocTocTree', {
    treeDataProvider: provider,
    showCollapseAll: true,
  });
  context.subscriptions.push(treeView);
  updateTreeViewTitle();

  context.subscriptions.push(
    vscode.commands.registerCommand('diplodocTocTree.refresh', () => provider?.refresh())
  );

  const applyMode = (mode: 'tree' | 'list') => {
    if (!provider) {
      return;
    }
    provider.setViewMode(mode);
    updateTreeViewTitle();
    vscode.window.setStatusBarMessage(
      mode === 'list' ? 'TOC: режим списка' : 'TOC: режим дерева',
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
    vscode.commands.registerCommand('diplodocTocTree.refreshNode', (element?: TreeElement) => {
      provider?.refresh();
      if (element) {
        provider?.refreshNode(element);
      }
    })
  );

  // Показать / спрятать артефакты (картинки и пр.)
  const toggleAssets = (element?: TreeElement) => {
        if (!element || element.kind !== 'toc') {
          return;
        }
        provider?.toggleAssets(element.folderPath);
  };
  context.subscriptions.push(
    vscode.commands.registerCommand('diplodocTocTree.showAssets', toggleAssets)
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('diplodocTocTree.hideAssets', toggleAssets)
  );

  context.subscriptions.push(
    vscode.commands.registerCommand(
      'diplodocTocTree.openFile',
      async (filePath: string) => {
        if (!filePath || !fs.existsSync(filePath)) {
          vscode.window.showWarningMessage(`Файл не найден: ${filePath}`);
          return;
        }
        // Uri.file корректно кодирует кириллицу; проблема была в showTextDocument
        // (он только для текста). vscode.open открывает md, yaml, png и т.д.
        const uri = vscode.Uri.file(filePath);
        const TEXT_EXT = new Set([
          '.md', '.yaml', '.yml', '.json', '.txt', '.ts', '.js', '.css', '.html', '.xml',
        ]);
        const ext = filePath.includes('.')
          ? filePath.slice(filePath.lastIndexOf('.')).toLowerCase()
          : '';
        if (TEXT_EXT.has(ext)) {
          // Для текста: переиспользовать вкладку, если уже открыта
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
          return;
        }
        // Картинки, бинарники, прочее — штатный open VS Code
        await vscode.commands.executeCommand('vscode.open', uri);
      }
    )
  );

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
        await callHelper(w.helperCmd, getFolderPathFromElement(element));
        provider?.refresh();
      })
    );
  }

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
