// src/helperCommands.ts
export interface HelperCommandSpec {
    /** ID команды в diplodochelpermanager (регистрируется в package.json TOC Tree) */
    readonly id: string;
    /** ID команды в diplodoc-helper (вызывается через executeCommand) */
    readonly helperId: string;
    /** Команде нужен URI элемента (Explorer-команды) */
    readonly needsUri: boolean;
    /** Команде нужен активный редактор (Editor-команды) */
    readonly needsEditor: boolean;
}

/**
 * Все команды, которые diplodochelpermanager делегирует в diplodoc-helper.
 * Структура повторяет меню diplodocHelper.
 */
export const HELPER_COMMANDS: ReadonlyArray<HelperCommandSpec> = [
    // ─── Explorer: основной раздел ───
    { id: 'diplodochelpermanager.createSection', helperId: 'diplodoc-helper.section.create', needsUri: true, needsEditor: false },
    { id: 'diplodochelpermanager.deleteSection', helperId: 'diplodoc-helper.smart.delete', needsUri: true, needsEditor: false },
    { id: 'diplodochelpermanager.renameSection', helperId: 'diplodoc-helper.renameSection', needsUri: true, needsEditor: false },
    { id: 'diplodochelpermanager.moveSection', helperId: 'diplodoc-helper.moveSection', needsUri: true, needsEditor: false },
    { id: 'diplodochelpermanager.convertToSection',helperId:'diplodoc-helper.section.convert.toSection', needsUri: true, needsEditor: false},
    { id: 'diplodochelpermanager.copyLink', helperId: 'diplodoc-helper.copyLink', needsUri: true, needsEditor: false },

    // ─── Editor: основной раздел ───
    { id: 'diplodochelpermanager.content.append', helperId:'diplodoc-helper.content.append', needsUri: true, needsEditor: false},
    { id: 'diplodochelpermanager.moveContent', helperId: 'diplodoc-helper.moveContent', needsUri: false, needsEditor: true },
    { id: 'diplodochelpermanager.duplicateContent', helperId: 'diplodoc-helper.duplicateContent', needsUri: false, needsEditor: true },
    { id: 'diplodochelpermanager.pasteImageFromClipboard', helperId: 'diplodoc-helper.pasteImageFromClipboard', needsUri: false, needsEditor: true },
    { id: 'diplodochelpermanager.pasteImageFromList', helperId: 'diplodoc-helper.pasteImageFromList', needsUri: false, needsEditor: true },
    { id: 'diplodochelpermanager.pasteLink', helperId: 'diplodoc-helper.pasteLink', needsUri: false, needsEditor: true },
    { id: 'diplodochelpermanager.handleTableSize', helperId: 'diplodoc-helper.handleTableSize', needsUri: false, needsEditor: true },
    { id: 'diplodochelpermanager.abbrAdd', helperId: 'diplodoc-helper.abbr.Add', needsUri: false, needsEditor: true },
    { id: 'diplodochelpermanager.termAdd', helperId: 'diplodoc-helper.term.Add', needsUri: false, needsEditor: true },
    { id: 'diplodochelpermanager.gostInsert', helperId: 'diplodoc-helper.gost.Insert', needsUri: false, needsEditor: true },
    { id: 'diplodochelpermanager.footnoteInsert', helperId: 'diplodoc-helper.footnote.add', needsUri: false, needsEditor: true },
    { id: 'diplodochelpermanager.anchorInsert', helperId: 'diplodoc-helper.link.addAnchor', needsUri: false, needsEditor: true },
    { id: 'diplodochelpermanager.yamlFormat', helperId: 'diplodoc-helper.yaml.format', needsUri: false, needsEditor: true },
    { id: 'diplodochelpermanager.mdFormat', helperId: 'diplodoc-helper.md.format', needsUri: false, needsEditor: true },
    { id: 'diplodochelpermanager.note.add', helperId: 'diplodoc-helper.note.add', needsUri: false, needsEditor: true },
    { id: 'diplodochelpermanager.term.footnote.add', helperId: 'diplodoc-helper.term.footnote.Add', needsUri: false, needsEditor: true },
    { id: 'diplodochelpermanager.abbr.footnote.add', helperId: 'diplodoc-helper.abbr.footnote.Add', needsUri: false, needsEditor: true },
    { id: 'diplodochelpermanager.gost.footnote.Add', helperId: 'diplodoc-helper.gost.footnote.Add', needsUri: false, needsEditor: true },

    // ─── Explorer: подменю Context ───
    { id: 'diplodochelpermanager.contextUpdate', helperId: 'diplodoc-helper.context.Update', needsUri: true, needsEditor: false },
    { id: 'diplodochelpermanager.contextDelete', helperId: 'diplodoc-helper.context.Delete', needsUri: true, needsEditor: false },
    { id: 'diplodochelpermanager.generateContexts', helperId: 'diplodoc-helper.generateContexts', needsUri: false, needsEditor: false },

    // ─── Explorer: подменю Helptag ───
    { id: 'diplodochelpermanager.helptagUpdate', helperId: 'diplodoc-helper.helptag.Update', needsUri: true, needsEditor: false },
    { id: 'diplodochelpermanager.helptagDelete', helperId: 'diplodoc-helper.helptag.Delete', needsUri: true, needsEditor: false },
    { id: 'diplodochelpermanager.generateHelpMaps', helperId: 'diplodoc-helper.generateHelpMaps', needsUri: false, needsEditor: false },

    // ─── Explorer: подменю Lint ───
    { id: 'diplodochelpermanager.linterLinks', helperId: 'diplodoc-helper.linter.links', needsUri: true, needsEditor: false },
    { id: 'diplodochelpermanager.wipeEmptyDirectories', helperId: 'diplodoc-helper.wipeEmptyDirectories', needsUri: true, needsEditor: false },
    { id: 'diplodochelpermanager.linterSectionIndex', helperId: 'diplodoc-helper.linter.sectionIndex', needsUri: true, needsEditor: false },
    { id: 'diplodochelpermanager.fixSectionIndex', helperId: 'diplodoc-helper.fix.sectionIndex', needsUri: true, needsEditor: false },
    { id: 'diplodochelpermanager.linter.yaml', helperId: 'diplodoc-helper.linter.yaml', needsUri: true, needsEditor: false },
    { id: 'diplodochelpermanager.fix.yaml', helperId: 'diplodoc-helper.fix.yaml', needsUri: true, needsEditor: false },
    { id: 'diplodochelpermanager.linter.frontmatter', helperId: 'diplodoc-helper.linter.frontmatter', needsUri: true, needsEditor: false },


    // ─── Explorer: подменю Reindexier ───
    { id: 'diplodochelpermanager.reindexDirectories', helperId: 'diplodoc-helper.reindexDirectories', needsUri: true, needsEditor: false },
    { id: 'diplodochelpermanager.reindexFigures', helperId: 'diplodoc-helper.reindexFigures', needsUri: true, needsEditor: false },
    { id: 'diplodochelpermanager.reindexFootnotes', helperId: 'diplodoc-helper.reindexFootnotes', needsUri: true, needsEditor: false },

    // ─── Explorer: подменю Abbrs ───
    { id: 'diplodochelpermanager.generateAbbrs', helperId: 'diplodoc-helper.generateAbbrs', needsUri: false, needsEditor: false },
    { id: 'diplodochelpermanager.linterAbbrs', helperId: 'diplodoc-helper.linter.abbrs', needsUri: true, needsEditor: false },

    // ─── Explorer: подменю Terms ───
    { id: 'diplodochelpermanager.generateTerms', helperId: 'diplodoc-helper.generateTerms', needsUri: false, needsEditor: false },
    { id: 'diplodochelpermanager.linterTerms', helperId: 'diplodoc-helper.linter.terms', needsUri: true, needsEditor: false },

    // ─── Explorer: подменю Other ───
    { id: 'diplodochelpermanager.generateBreadcrumbs', helperId: 'diplodoc-helper.generateBreadcrumbs', needsUri: false, needsEditor: false },
    { id: 'diplodochelpermanager.generateContextmap', helperId: 'diplodoc-helper.generateContextmap', needsUri: false, needsEditor: false },
    { id: 'diplodochelpermanager.installScripts', helperId: 'diplodoc-helper.installScripts', needsUri: false, needsEditor: false },
    { id: 'diplodochelpermanager.settings', helperId: 'diplodoc-helper.settings', needsUri: false, needsEditor: false },

    //
    { id: 'diplodochelpermanager.featureMap.openEditor', helperId: 'featureMap.openEditor', needsUri: false, needsEditor: false },
    { id: 'diplodochelpermanager.featureMap.generate', helperId: 'featureMap.generate', needsUri: false, needsEditor: false },

];

/** Быстрый поиск по id */
export function findHelperCommand(id: string): HelperCommandSpec | undefined {
    return HELPER_COMMANDS.find(c => c.id === id);
}