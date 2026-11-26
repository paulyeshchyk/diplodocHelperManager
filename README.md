# Diplodoc TOC Tree

Дерево документации по `toc.yaml` (Diplodoc). Работает **вместе** с [Diplodoc Helper](https://marketplace.visualstudio.com/items?itemName=paulyestchick.diplodochelper) — операции create/rename/move/delete вызывают его команды.

## Условие

В корне workspace:

```
docs/
  .yfm
  ru/toc.yaml
  en/toc.yaml   # опционально
```

## UI

### Inline-кнопки (при наведении на ноду)

| Кнопка | Действие |
|--------|----------|
| $(new-folder) | Создать раздел → `diplodoc-helper.createSection` |
| $(trash) | Удалить → `diplodoc-helper.smart.delete` |
| $(refresh) | Обновить дерево |

### Контекстное меню (ПКМ)

- Создать раздел
- Переименовать
- Переместить
- Удалить
- Копировать ссылку
- Обновить ноду

В команды Helper передаётся `vscode.Uri` папки секции (`folderPath` ноды или `langDir` для корня языка).

## Разработка

```bash
npm install
npm run compile
# F5 → Run Extension
```

Оба расширения должны быть активны в Extension Development Host (Helper — установленный, TOC Tree — из этой папки).
