// src/extension.ts
import * as fs from 'fs';
import path from 'path';
import * as vscode from 'vscode';
import { HELPER_COMMANDS, HelperCommandSpec } from './helperCommands';
import { findDocsRoot } from './tocModel';
import {
    FsElement,
    TocTreeProvider,
    TreeElement,
    getFolderPathFromElement,
} from './tocTreeProvider';
import { TocDragAndDropController } from './tocDragAndDrop';

let provider: TocTreeProvider | undefined;
let treeView: vscode.TreeView<TreeElement> | undefined;

const openLocalFileExternal = async (filePath: string): Promise<void> => {
    const uri = vscode.Uri.file(filePath);
    try {
        const ok = await vscode.env.openExternal(uri);
        if (ok) {
            return;
        }
    } catch (err) {
        console.warn('[diplodochelpermanager] openExternal failed:', filePath, err);
    }

    const { spawn } = await import('child_process');
    if (process.platform === 'win32') {
        const normalized = path.win32.normalize(filePath);
        // Запускаем через explorer.exe или PowerShell Start-Process без cmd /c start кавычек
        spawn(
            'powershell.exe',
            [
                '-NoProfile',
                '-NonInteractive',
                '-WindowStyle',
                'Hidden',
                '-Command',
                `Start-Process -FilePath ${JSON.stringify(normalized)}`,
            ],
            { detached: true, stdio: 'ignore', windowsHide: true }
        ).unref();
    } else if (process.platform === 'darwin') {
        spawn('open', [filePath], { detached: true, stdio: 'ignore' }).unref();
    } else {
        spawn('xdg-open', [filePath], { detached: true, stdio: 'ignore' }).unref();
    }
};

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

    vscode.commands.executeCommand('setContext', 'diplodochelpermanager.assetLabelMode', 'alias');

    vscode.commands.executeCommand(
        'setContext',
        'diplodochelpermanager.assetDisplayMode',
        provider.assetDisplayMode // изначально 'alias'
    );

    const controller = new TocDragAndDropController(provider);
    treeView = vscode.window.createTreeView('diplodochelpermanager', {
        treeDataProvider: provider,
        showCollapseAll: true,
        dragAndDropController: controller,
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
        vscode.commands.registerCommand('diplodochelpermanager.toggleAssetLabelMode.toName', () => {
            if (!provider) return;
            provider.setAssetDisplayMode('name');
            vscode.window.setStatusBarMessage('Ассеты: показано имя файла', 2500);
        }),
        vscode.commands.registerCommand('diplodochelpermanager.toggleAssetLabelMode.toAlias', () => {
            if (!provider) return;
            provider.setAssetDisplayMode('alias');
            vscode.window.setStatusBarMessage('Ассеты: показан псевдоним (figureCaption)', 2500);
        })
    );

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


    const getTargetFsPath = (arg?: unknown): string | undefined => {
        if (arg instanceof vscode.Uri) return arg.fsPath;
        if (arg && typeof arg === 'object' && 'kind' in arg && (arg as TreeElement).kind === 'fs') {
            return (arg as FsElement).fullPath;
        }
        return undefined;
    };

    context.subscriptions.push(
        vscode.commands.registerCommand('diplodochelpermanager.revealInFileManager', async (arg?: unknown) => {
            const targetPath = getTargetFsPath(arg);
            if (!targetPath || !fs.existsSync(targetPath)) {
                vscode.window.showWarningMessage('Путь не найден.');
                return;
            }
            const { spawn } = await import('child_process');
            if (process.platform === 'win32') {
                spawn('explorer.exe', ['/select,', path.win32.normalize(targetPath)], {
                    detached: true,
                    stdio: 'ignore',
                }).unref();
            } else if (process.platform === 'darwin') {
                spawn('open', ['-R', targetPath], {
                    detached: true,
                    stdio: 'ignore',
                }).unref();
            } else {
                const dirToOpen = fs.statSync(targetPath).isDirectory()
                    ? targetPath
                    : path.dirname(targetPath);
                spawn('xdg-open', [dirToOpen], {
                    detached: true,
                    stdio: 'ignore',
                }).unref();
            }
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