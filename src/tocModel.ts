import * as path from 'path';
import * as fs from 'fs';
import * as yaml from 'js-yaml';

/**
 * Editor-only метаданные пункта toc (Diplodoc их игнорирует).
 *
 * Пример в toc.yaml:
 *   - name: ГОСТы
 *     href: gosts/index.md
 *     editor:
 *       open: gosts/gosts.yaml    # открыть вместо md
 *       visible: false           # не показывать техпису в панели
 */
export interface EditorMeta {
  /** Относительный (от папки языка или от папки секции) или абсолютный путь */
  open?: string;
  /** false — скрыть ноду в TOC Tree; по умолчанию true */
  visible?: boolean;
}

export interface TocNodeData {
  name: string;
  href?: string;
  /** Файл, который реально открываем при клике (md или подмена) */
  filePath?: string;
  /** Исходный md/yaml из href (если подмена отсутствует — откроем его) */
  primaryFilePath?: string;
  /** Подмена из editor.open (если указана) */
  editorOpenPath?: string;
  /** true, если editor.open задан, но файл на диске не найден */
  editorOpenMissing?: boolean;
  folderPath?: string;
  /** Diplodoc hidden */
  hidden?: boolean;
  /** Скрыть только в панели техписа */
  editorVisible?: boolean;
  children: TocNodeData[];
  sourceToc?: string;
}

export interface LangRoot {
  lang: string;
  langDir: string;
  children: TocNodeData[];
}

export interface ProjectRoots {
  docsRoot: string;
  yfmPath: string;
  languages: string[];
  roots: LangRoot[];
}

const EXCLUDED_ASSET_NAMES = new Set(['toc.yaml', 'index.yaml', 'index.md']);

export function findDocsRoot(workspaceRoot: string): string | undefined {
  const candidate = path.join(workspaceRoot, 'docs');
  const yfm = path.join(candidate, '.yfm');
  if (fs.existsSync(yfm) && fs.statSync(yfm).isFile()) {
    return candidate;
  }
  return undefined;
}

export function readLanguages(yfmPath: string): string[] {
  const content = fs.readFileSync(yfmPath, 'utf8');
  const data = yaml.load(content) as any;
  const langs: string[] = [];

  if (Array.isArray(data?.langs)) {
    for (const l of data.langs) {
      if (typeof l === 'string' && l.trim()) {
        langs.push(l.trim());
      }
    }
  }
  if (typeof data?.lang === 'string' && data.lang.trim()) {
    const primary = data.lang.trim();
    if (!langs.includes(primary)) {
      langs.unshift(primary);
    }
  }
  if (Array.isArray(data?.['docs-viewer']?.langs)) {
    for (const l of data['docs-viewer'].langs) {
      if (typeof l === 'string' && l.trim() && !langs.includes(l.trim())) {
        langs.push(l.trim());
      }
    }
  }
  return langs.length > 0 ? langs : ['ru'];
}

function parseEditorMeta(item: any): EditorMeta | undefined {
  if (!item || typeof item !== 'object') {
    return undefined;
  }
  if (item.editor && typeof item.editor === 'object') {
    const open = typeof item.editor.open === 'string' ? item.editor.open : undefined;
    const visible =
      typeof item.editor.visible === 'boolean' ? item.editor.visible : undefined;
    if (open !== undefined || visible !== undefined) {
      return { open, visible };
    }
  }
  // плоские алиасы на всякий случай
  const open = typeof item.editorOpen === 'string' ? item.editorOpen : undefined;
  const visible =
    typeof item.editorVisible === 'boolean' ? item.editorVisible : undefined;
  if (open !== undefined || visible !== undefined) {
    return { open, visible };
  }
  return undefined;
}

function resolveExisting(...candidates: string[]): string | undefined {
  for (const c of candidates) {
    if (c && fs.existsSync(c)) {
      return c;
    }
  }
  return undefined;
}

function resolveFolderPath(
  langDir: string,
  tocDir: string,
  href?: string,
  includePath?: string
): string | undefined {
  if (includePath) {
    const nestedToc =
      resolveExisting(path.resolve(langDir, includePath), path.resolve(tocDir, includePath)) ??
      path.resolve(langDir, includePath);
    if (fs.existsSync(nestedToc)) {
      return path.dirname(nestedToc);
    }
  }
  if (href) {
    const file =
      resolveExisting(path.resolve(langDir, href), path.resolve(tocDir, href)) ??
      path.resolve(langDir, href);
    return path.dirname(file);
  }
  return undefined;
}

/**
 * Резолв editor.open относительно langDir, папки секции, tocDir.
 */
function resolveEditorOpen(
  openRel: string,
  langDir: string,
  sectionDir: string | undefined,
  tocDir: string
): { path?: string; missing: boolean } {
  const candidates = [
    path.resolve(langDir, openRel),
    sectionDir ? path.resolve(sectionDir, openRel) : '',
    path.resolve(tocDir, openRel),
  ].filter(Boolean);
  const found = resolveExisting(...candidates);
  if (found) {
    return { path: found, missing: false };
  }
  return { path: candidates[0], missing: true };
}

function loadTocRecursive(
  tocFilePath: string,
  langDir: string,
  visited: Set<string> = new Set()
): TocNodeData[] {
  const normalized = path.normalize(tocFilePath);
  if (visited.has(normalized)) {
    return [];
  }
  visited.add(normalized);

  if (!fs.existsSync(tocFilePath)) {
    return [];
  }

  let data: any;
  try {
    data = yaml.load(fs.readFileSync(tocFilePath, 'utf8'));
  } catch {
    return [];
  }

  const items: any[] = Array.isArray(data?.items) ? data.items : [];
  const result: TocNodeData[] = [];
  const tocDir = path.dirname(tocFilePath);

  for (const item of items) {
    if (!item || typeof item !== 'object') {
      continue;
    }

    const editor = parseEditorMeta(item);
    // Скрытые только для панели техписа — не попадаем в дерево
    if (editor?.visible === false) {
      continue;
    }

    const name = typeof item.name === 'string' ? item.name : item.href || 'Без имени';
    const href = typeof item.href === 'string' ? item.href : undefined;
    const includePath =
      item.include && typeof item.include === 'object' && typeof item.include.path === 'string'
        ? item.include.path
        : undefined;

    const folderPath = resolveFolderPath(langDir, tocDir, href, includePath);

    let primaryFilePath: string | undefined;
    if (href) {
      primaryFilePath = resolveExisting(
        path.resolve(langDir, href),
        path.resolve(tocDir, href)
      );
    }

    let editorOpenPath: string | undefined;
    let editorOpenMissing = false;
    if (editor?.open) {
      const resolved = resolveEditorOpen(editor.open, langDir, folderPath, tocDir);
      editorOpenPath = resolved.path;
      editorOpenMissing = resolved.missing;
    }

    // Что открываем по клику: подмена если есть на диске, иначе primary
    const filePath =
      editorOpenPath && !editorOpenMissing
        ? editorOpenPath
        : primaryFilePath;

    const node: TocNodeData = {
      name,
      href,
      primaryFilePath,
      editorOpenPath,
      editorOpenMissing: editor?.open ? editorOpenMissing : undefined,
      filePath,
      folderPath,
      hidden: item.hidden === true,
      editorVisible: editor?.visible,
      children: [],
      sourceToc: tocFilePath,
    };

    if (includePath) {
      const nestedToc = resolveExisting(
        path.resolve(langDir, includePath),
        path.resolve(tocDir, includePath)
      );
      if (nestedToc) {
        node.children = loadTocRecursive(nestedToc, langDir, new Set(visited));
      }
    }

    if (Array.isArray(item.items) && item.items.length > 0) {
      for (const child of item.items) {
        const childEditor = parseEditorMeta(child);
        if (childEditor?.visible === false) {
          continue;
        }
        const childName =
          typeof child.name === 'string' ? child.name : child.href || 'Без имени';
        const childHref = typeof child.href === 'string' ? child.href : undefined;
        const childFolder = resolveFolderPath(langDir, tocDir, childHref, undefined);
        let childPrimary: string | undefined;
        if (childHref) {
          childPrimary = resolveExisting(
            path.resolve(langDir, childHref),
            path.resolve(tocDir, childHref)
          );
        }
        let childOpen: string | undefined;
        let childMissing = false;
        if (childEditor?.open) {
          const r = resolveEditorOpen(childEditor.open, langDir, childFolder, tocDir);
          childOpen = r.path;
          childMissing = r.missing;
        }
        node.children.push({
          name: childName,
          href: childHref,
          primaryFilePath: childPrimary,
          editorOpenPath: childOpen,
          editorOpenMissing: childEditor?.open ? childMissing : undefined,
          filePath: childOpen && !childMissing ? childOpen : childPrimary,
          folderPath: childFolder,
          hidden: child.hidden === true,
          children: [],
          sourceToc: tocFilePath,
        });
      }
    }

    result.push(node);
  }

  return result;
}

export function buildProjectModel(workspaceRoot: string): ProjectRoots | undefined {
  const docsRoot = findDocsRoot(workspaceRoot);
  if (!docsRoot) {
    return undefined;
  }
  const yfmPath = path.join(docsRoot, '.yfm');
  const languages = readLanguages(yfmPath);
  const roots: LangRoot[] = [];

  for (const lang of languages) {
    const langDir = path.join(docsRoot, lang);
    if (!fs.existsSync(langDir) || !fs.statSync(langDir).isDirectory()) {
      continue;
    }
    const tocPath = path.join(langDir, 'toc.yaml');
    if (!fs.existsSync(tocPath)) {
      continue;
    }
    roots.push({
      lang,
      langDir,
      children: loadTocRecursive(tocPath, langDir),
    });
  }

  if (roots.length === 0) {
    return undefined;
  }
  return { docsRoot, yfmPath, languages, roots };
}

/**
 * Содержимое папки секции для режима «показать артефакты».
 * Исключаем toc.yaml, index.yaml и папки дочерних статей (из toc-детей).
 */
export function listSectionAssets(
  sectionFolder: string,
  childSectionFolders: Set<string>
): Array<{ name: string; fullPath: string; isDirectory: boolean }> {
  if (!fs.existsSync(sectionFolder) || !fs.statSync(sectionFolder).isDirectory()) {
    return [];
  }

  const entries = fs.readdirSync(sectionFolder, { withFileTypes: true });
  const result: Array<{ name: string; fullPath: string; isDirectory: boolean }> = [];

  for (const ent of entries) {
    if (ent.name.startsWith('.')) {
      continue;
    }
    if (EXCLUDED_ASSET_NAMES.has(ent.name)) {
      continue;
    }
    const full = path.join(sectionFolder, ent.name);
    if (ent.isDirectory()) {
      const norm = path.normalize(full);
      // папка дочерней статьи из toc — не показываем (она уже нода дерева)
      if (childSectionFolders.has(norm)) {
        continue;
      }
      result.push({ name: ent.name, fullPath: full, isDirectory: true });
    } else if (ent.isFile()) {
      result.push({ name: ent.name, fullPath: full, isDirectory: false });
    }
  }

  result.sort((a, b) => {
    if (a.isDirectory !== b.isDirectory) {
      return a.isDirectory ? -1 : 1;
    }
    return a.name.localeCompare(b.name, 'ru');
  });
  return result;
}

/** Рекурсивно — файлы/папки внутри asset-папки (без фильтра child sections) */
export function listDirAssets(
  dir: string
): Array<{ name: string; fullPath: string; isDirectory: boolean }> {
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    return [];
  }
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const result: Array<{ name: string; fullPath: string; isDirectory: boolean }> = [];
  for (const ent of entries) {
    if (ent.name.startsWith('.')) {
      continue;
    }
    if (EXCLUDED_ASSET_NAMES.has(ent.name)) {
      continue;
    }
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      result.push({ name: ent.name, fullPath: full, isDirectory: true });
    } else if (ent.isFile()) {
      result.push({ name: ent.name, fullPath: full, isDirectory: false });
    }
  }
  result.sort((a, b) => {
    if (a.isDirectory !== b.isDirectory) {
      return a.isDirectory ? -1 : 1;
    }
    return a.name.localeCompare(b.name, 'ru');
  });
  return result;
}
