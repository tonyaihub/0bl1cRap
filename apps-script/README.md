# Google Диск через Apps Script

Скрипт створює папку `0bl1cRap` на Google Диску та таблицю `0bl1cRap Tables` з п'ятьма вкладками:

| Ключ | Вкладка | Призначення |
| --- | --- | --- |
| `users` | `Особовий склад` | Особовий склад (id, ПІБ, Позивний, Звання, Посада, Телефон, Email, Відділ, Дата народження, Дата прийому до підрозділу, Примітки) |
| `maino` | `maino` | Майно |
| `vacation` | `vacation` | Відпустки |
| `work` | `work` | Графік робіт |
| `loc` | `loc` | Локації |

## Підключення

1. Відкрийте [script.google.com](https://script.google.com) та створіть новий проєкт.
2. Замініть вміст `Code.gs` кодом із цього репозиторію (`apps-script/Code.gs`).
3. За потреби задайте `CONFIG.TOKEN` — тоді клієнт має передавати той самий токен.
4. Натисніть **Deploy → New deployment → Web app**.
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
5. Підтвердіть доступ до Google Диску та таблиць.
6. Скопіюйте URL, що закінчується на `/exec`.
7. У застосунку відкрийте **Налаштування → Google Диск (Apps Script)**, вставте URL і натисніть **Перевірити зв'язок**.

## HTTP API

Усі відповіді — JSON.

- `GET ?action=ping` — перевірка зв'язку, повертає список таблиць і посилання на таблицю.
- `GET ?action=read&table=<key>` — читання рядків таблиці.
- `POST ?action=write&table=<key>` з тілом `{ "rows": [ ... ] }` — додавання або оновлення рядків за `id`.
- `POST ?action=replace&table=<key>` з тілом `{ "rows": [ ... ] }` — повна заміна рядків.

Якщо задано `CONFIG.TOKEN`, додайте `token=<TOKEN>` у query або поле `token` у тіло запиту.

## Приклад відповіді ping

```json
{
  "ok": true,
  "app": "0bl1cRap",
  "version": 1,
  "spreadsheetUrl": "https://docs.google.com/spreadsheets/d/...",
  "tables": [
    { "key": "users", "title": "Користувачі", "sheetTitle": "users" }
  ]
}
```
