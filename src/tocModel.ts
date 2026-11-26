import * as path from 'path';
import * as fs from 'fs';
import * as yaml from 'js-yaml';

/** Один пункт из toc.yaml (после разворачивания include) */
export interface TocNodeData {
  /** Отображаемое имя */
  name: string;
  /** Относительный путь к md/yaml (от папки языка) */
  href?: string;
  /** Абсолютный путь к файлу, который нужно открыть при клике */
  filePath?: string;
  /**
   * Абсолютный путь к папке секции (для create/rename/delete/move).
   * Обычно dirname(href) или dirname(include.path).
   */
  folderPath?: string;
  /** Скрытый пункт (hidden: true) */
  hidden?: boolean;
  /** Дочерние узлы */
  children: TocNodeData[];
  /** Исходный путь toc.yaml, из которого взята нода */
  sourceToc?: string;
}

/** Корневой узел языка (ru / en) */
export interface LangRoot {
  lang: string;
  /** Абсолютный путь к папке языка (docs/ru) */
  langDir: string;
  children: TocNodeData[];
}

export interface ProjectRoots {
  docsRoot: string;
  yfmPath: string;
  languages: string[];
  roots: LangRoot[];
}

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

/**
 * Вычисляет папку секции по href / include.path.
 */
function resolveFolderPath(
  langDir: string,
  tocDir: string,
  href?: string,
  includePath?: string
): string | undefined {
  // 1) include.path → папка, где лежит вложенный toc.yaml
  if (includePath) {
    let nestedToc = path.resolve(langDir, includePath);
    if (!fs.existsSync(nestedToc)) {
      nestedToc = path.resolve(tocDir, includePath);
    }
    if (fs.existsSync(nestedToc)) {
      return path.dirname(nestedToc);
    }
  }

  // 2) href → папка файла (…/Предисловие/index.md → …/Предисловие)
  if (href) {
    let file = path.resolve(langDir, href);
    if (!fs.existsSync(file)) {
      file = path.resolve(tocDir, href);
    }
    if (fs.existsSync(file)) {
      return path.dirname(file);
    }
    // даже если файла ещё нет — берём dirname от ожидаемого пути
    return path.dirname(path.resolve(langDir, href));
  }

  return undefined;
}

function loadTocRecursive(
  tocFilePath: string,
  langDir: string,
  visited: Set<string> = new Set()
): TocNodeData[] {
  const normalized = path.normalize(tocFilePath);
  if (visited.has(normalized)) {
    console.warn(`[diplodoc-toc-tree] Cycle detected: ${normalized}`);
    return [];
  }
  visited.add(normalized);

  if (!fs.existsSync(tocFilePath)) {
    console.warn(`[diplodoc-toc-tree] toc not found: ${tocFilePath}`);
    return [];
  }

  let data: any;
  try {
    const content = fs.readFileSync(tocFilePath, 'utf8');
    data = yaml.load(content);
  } catch (e) {
    console.error(`[diplodoc-toc-tree] Failed to parse ${tocFilePath}`, e);
    return [];
  }

  const items: any[] = Array.isArray(data?.items) ? data.items : [];
  const result: TocNodeData[] = [];
  const tocDir = path.dirname(tocFilePath);

  for (const item of items) {
    if (!item || typeof item !== 'object') {
      continue;
    }

    const name = typeof item.name === 'string' ? item.name : item.href || 'Без имени';
    const hidden = item.hidden === true;
    const href = typeof item.href === 'string' ? item.href : undefined;
    const includePath =
      item.include && typeof item.include === 'object' && typeof item.include.path === 'string'
        ? item.include.path
        : undefined;

    const node: TocNodeData = {
      name,
      href,
      hidden,
      children: [],
      sourceToc: tocFilePath,
      folderPath: resolveFolderPath(langDir, tocDir, href, includePath),
    };

    if (href) {
      const candidate = path.resolve(langDir, href);
      if (fs.existsSync(candidate)) {
        node.filePath = candidate;
      } else {
        const alt = path.resolve(tocDir, href);
        if (fs.existsSync(alt)) {
          node.filePath = alt;
        }
      }
    }

    // include → дети
    if (includePath) {
      let nestedToc = path.resolve(langDir, includePath);
      if (!fs.existsSync(nestedToc)) {
        nestedToc = path.resolve(tocDir, includePath);
      }
      if (fs.existsSync(nestedToc)) {
        node.children = loadTocRecursive(nestedToc, langDir, new Set(visited));
      } else {
        console.warn(`[diplodoc-toc-tree] include not found: ${includePath} (from ${tocFilePath})`);
      }
    }

    // inline items
    if (Array.isArray(item.items) && item.items.length > 0) {
      for (const child of item.items) {
        const childName = typeof child.name === 'string' ? child.name : child.href || 'Без имени';
        const childHref = typeof child.href === 'string' ? child.href : undefined;
        const childNode: TocNodeData = {
          name: childName,
          href: childHref,
          hidden: child.hidden === true,
          children: [],
          sourceToc: tocFilePath,
          folderPath: resolveFolderPath(langDir, tocDir, childHref, undefined),
        };
        if (childHref) {
          const c = path.resolve(langDir, childHref);
          if (fs.existsSync(c)) {
            childNode.filePath = c;
          }
        }
        node.children.push(childNode);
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
      console.warn(`[diplodoc-toc-tree] language folder missing: ${langDir}`);
      continue;
    }

    const tocPath = path.join(langDir, 'toc.yaml');
    if (!fs.existsSync(tocPath)) {
      console.warn(`[diplodoc-toc-tree] toc.yaml missing in ${langDir}`);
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
