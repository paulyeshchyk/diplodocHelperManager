// src/extension.ts
import * as vscode from 'vscode';
import * as fs from 'fs';
import {
    TocTreeProvider,
    TreeElement,
    getFolderPathFromElement,
} from './tocTreeProvider';
import { findDocsRoot } from './tocModel';
import { HELPER_COMMANDS, HelperCommandSpec } from './helperCommands';

let provider: TocTreeProvider | undefined;
let treeView: vscode.TreeView<TreeElement> | undefined;

// ─── Универсальный делегатор ────────────────────────────────────────────────

/**
 * Извлекает URI из аргумента команды.
 * - Для Explorer: arg — это TreeElement или vscode.Uri
 * - Для Editor: arg — undefined, берём URI активного редактора
 */
function resolveUri(spec: HelperCommandSpec, arg: unknown): vscode.Uri | undefined {
    if (spec.needsUri) {
        if (arg instanceof vscode.Uri) return arg;
        if (arg && typeof arg === 'object' && 'folderPath' in arg) {
            const folderPath = getFolderPathFromElement(arg as TreeElement);
            if (folderPath && fs.existsSync(folderPath)) {
                return vscode.Uri.file(folderPath);
            }
        }
        return undefined;
    }
    if (spec.needsEditor) {
        return vscode.window.activeTextEditor?.document.uri;
    }
    return undefined;
}

/**
 * Создаёт handler для делегирования команды в diplodoc-helper.
 */
function createDelegateHandler(spec: HelperCommandSpec): (...args: unknown[]) => Promise<void> {
    return async (...args: unknown[]) => {
        const uri = resolveUri(spec, args[0]);

        // Проверка: если нужен uri/editor, но их нет — сообщаем
        if (spec.needsUri && !uri) {
            vscode.window.showWarningMessage('Не удалось определить путь для этой команды.');
            return;
        }
        if (spec.needsEditor && !uri) {
            vscode.window.showWarningMessage('Команда доступна только в редакторе.');
            return;
        }

        try {
            // Передаём uri только если он нужен, иначе — без аргументов
            if (uri) {
                await vscode.commands.executeCommand(spec.helperId, uri);
            } else {
                await vscode.commands.executeCommand(spec.helperId);
            }
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            if (/command .* not found/i.test(msg) || /not found/i.test(msg)) {
                vscode.window.showErrorMessage(
                    `Команда «${spec.helperId}» недоступна. Установите расширение Diplodoc Helper.`
                );
            } else {
                vscode.window.showErrorMessage(`Ошибка «${spec.helperId}»: ${msg}`);
            }
        }
    };
}

// ─── Tree View ──────────────────────────────────────────────────────────────

function updateTreeViewTitle(): void {
    if (!treeView || !provider) return;
    treeView.title =
        provider.viewMode === 'list' ? 'Документация (список)' : 'Документация (дерево)';
}

export function activate(context: vscode.ExtensionContext) {
    const workspaceRoot =
        vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders.length > 0
            ? vscode.workspace.workspaceFolders[0].uri.fsPath
            : undefined;

    provider = new TocTreeProvider(workspaceRoot);
    vscode.commands.executeCommand('setContext', 'diplodochelpermanager.viewMode', 'tree');

    treeView = vscode.window.createTreeView('diplodochelpermanager', {
        treeDataProvider: provider,
        showCollapseAll: true,
    });
    context.subscriptions.push(treeView);
    updateTreeViewTitle();

    // ─── Встроенные команды TOC Tree ───
    context.subscriptions.push(
        vscode.commands.registerCommand('diplodochelpermanager.refresh', () => provider?.refresh())
    );

    const applyMode = (mode: 'tree' | 'list') => {
        if (!provider) return;
        provider.setViewMode(mode);
        updateTreeViewTitle();
        vscode.window.setStatusBarMessage(
            mode === 'list' ? 'TOC: режим списка' : 'TOC: режим дерева',
            2500
        );
    };
    context.subscriptions.push(
        vscode.commands.registerCommand('diplodochelpermanager.showAsList', () => applyMode('list'))
    );
    context.subscriptions.push(
        vscode.commands.registerCommand('diplodochelpermanager.showAsTree', () => applyMode('tree'))
    );
    context.subscriptions.push(
        vscode.commands.registerCommand('diplodochelpermanager.refreshNode', (element?: TreeElement) => {
            provider?.refresh();
            if (element) provider?.refreshNode(element);
        })
    );

    const toggleAssets = (element?: TreeElement) => {
        if (!element || element.kind !== 'toc') return;
        provider?.toggleAssets(element.folderPath);
    };
    context.subscriptions.push(
        vscode.commands.registerCommand('diplodochelpermanager.showAssets', toggleAssets)
    );
    context.subscriptions.push(
        vscode.commands.registerCommand('diplodochelpermanager.hideAssets', toggleAssets)
    );

    context.subscriptions.push(
        vscode.commands.registerCommand('diplodochelpermanager.openFile', async (filePath: string) => {
            if (!filePath || !fs.existsSync(filePath)) {
                vscode.window.showWarningMessage(`Файл не найден: ${filePath}`);
                return;
            }
            const uri = vscode.Uri.file(filePath);
            const TEXT_EXT = new Set([
                '.md', '.yaml', '.yml', '.json', '.txt', '.ts', '.js', '.css', '.html', '.xml',
            ]);
            const ext = filePath.includes('.')
                ? filePath.slice(filePath.lastIndexOf('.')).toLowerCase()
                : '';
            if (TEXT_EXT.has(ext)) {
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
            await vscode.commands.executeCommand('vscode.open', uri);
        })
    );

    // ─── Делегирование команд в diplodoc-helper ───
    for (const spec of HELPER_COMMANDS) {
        context.subscriptions.push(
            vscode.commands.registerCommand(spec.id, createDelegateHandler(spec))
        );
    }

    // ─── Watcher для toc.yaml ───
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

    console.log(`[diplodochelpermanager] activated, делегирует ${HELPER_COMMANDS.length} команд в diplodoc-helper`);
}

export function deactivate() {
    provider = undefined;
    treeView = undefined;
}