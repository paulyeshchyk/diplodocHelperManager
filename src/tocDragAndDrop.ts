import * as path from 'path';
import * as vscode from 'vscode';
import { TocTreeProvider, TreeElement, TocElement } from './tocTreeProvider';

const MIME = 'application/vnd.code.tree.diplodochelpermanager';

export class TocDragAndDropController implements vscode.TreeDragAndDropController<TreeElement> {
    readonly dragMimeTypes = [MIME];
    readonly dropMimeTypes = [MIME];

    constructor(private readonly provider: TocTreeProvider) { }

    handleDrag(sources: readonly TreeElement[], dataTransfer: vscode.DataTransfer): void {
        const payload = sources
            .map(s => this.toDragPayload(s))
            .filter((p): p is { path: string } => !!p);
        if (payload.length > 0) {
            dataTransfer.set(MIME, new vscode.DataTransferItem(payload));
        }
    }

    async handleDrop(
        target: TreeElement | undefined,
        dataTransfer: vscode.DataTransfer,
    ): Promise<void> {
        if (!target) return;
        const item = dataTransfer.get(MIME);
        if (!item) return;
        const sources = item.value as Array<{ path: string }> | undefined;
        if (!sources || sources.length === 0) return;

        if (sources.length > 1) {
            vscode.window.showWarningMessage('Перетаскивайте по одному разделу за раз');
            return;
        }

        const sourcePath = sources[0].path;
        const targetPath = this.toTargetPath(target);
        if (!targetPath) return;
        if (path.resolve(sourcePath) === path.resolve(targetPath)) return;

        const targetName =
            target.kind === 'toc' ? target.data.name : path.basename(targetPath);

        type Choice = {
            label: string;
            description: string;
            position: 'inside' | 'before' | 'after';
        };

        const choices: Choice[] = [
            {
                label: `$(arrow-down) Внутрь «${targetName}» (последним)`,
                description: 'станет вложенным элементом',
                position: 'inside',
            },
            {
                label: `$(arrow-up) Перед «${targetName}» (на уровень выше)`,
                description: 'перед целевым, на его уровне',
                position: 'before',
            },
            {
                label: `$(arrow-down) После «${targetName}» (на уровень выше)`,
                description: 'после целевого, на его уровне',
                position: 'after',
            },
        ];

        const picked = await vscode.window.showQuickPick(choices, {
            placeHolder: `Куда переместить «${path.basename(sourcePath)}»?`,
            matchOnDescription: true,
        });
        if (!picked) return;

        try {
            await vscode.commands.executeCommand('diplodoc-helper.dragNDropSection', {
                sourcePath,
                targetPath,
                position: picked.position,
            });
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            vscode.window.showErrorMessage(`Ошибка перемещения: ${msg}`);
        }

        this.provider.refresh();
    }

    private toDragPayload(el: TreeElement): { path: string } | null {
        if (el.kind === 'toc' && el.folderPath) {
            return { path: el.folderPath };
        }
        return null;
    }

    private toTargetPath(el: TreeElement): string | undefined {
        if (el.kind === 'toc') return el.folderPath;
        if (el.kind === 'lang') return el.folderPath;
        if (el.kind === 'fs' && el.isDirectory) return el.fullPath;
        return undefined;
    }
}