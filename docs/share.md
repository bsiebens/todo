# Share to ToDo

Send things to your ToDo Inbox from other apps: a web page, selected text, an email in Outlook.
Everything ends up as a task in the Inbox and syncs to all your devices.

| Where | How |
| --- | --- |
| iPhone, iPad | Share sheet → **Add to ToDo** (a Shortcut, below) |
| Mac | Share menu or **Services → Add to ToDo** on selected text (the same Shortcut), optionally a keyboard shortcut |
| Outlook (Windows, Mac, web) | **Add to ToDo** button on an open email (the add-in, below) |
| Windows, Android | Share sheet → **ToDo**, once the web app is installed from Edge or Chrome; you confirm the task in the app |
| Anywhere on the desktop | `Ctrl+Alt+N` / `⌘⌥N` quick entry (see [desktop.md](desktop.md)) |

## Share keys

Shortcuts and the Outlook add-in use a **share key**: a key that can add tasks to the Inbox and do nothing else.
It can't read, change or delete tasks, so a lost key gives nobody your list.

1. In ToDo open **Settings → Sync and sign-in → Share to ToDo**.
2. Type a name (e.g. *iPhone Shortcut* or *Outlook work*) and press **Make share key**.
3. Copy the key. It is shown only once.

Make one key per place so you can revoke them one at a time: the keys are listed under *Share to ToDo*, with when each was last used.

## Shortcut for iPhone, iPad and Mac

One Shortcut gives you *Add to ToDo* in the share sheet (iPhone, iPad, Mac) and in the Mac's Services menu.
Make it in the **Shortcuts** app; it syncs through iCloud to your other Apple devices.

1. New shortcut, name it **Add to ToDo**.
2. Open its details (ⓘ on iPhone, the sidebar on Mac) and turn on **Show in Share Sheet**.
   On a Mac also turn on **Use as Quick Action → Services Menu** (and pick a keyboard shortcut if you like).
3. The first action becomes *Receive* ***Text*** *and* ***URLs*** *from Share Sheet*. Set *If there's no input* to **Ask For Text** so it also works from the Shortcuts widget or Siri.
4. Add **Get Contents of URL**:
   - URL: `https://<your server>/api/share`
   - Method: **POST**
   - Headers: `Authorization` = `Bearer <your share key>`
   - Request Body: **JSON**, with
     - `title` (Text) = **Shortcut Input**
     - `source` (Text) = `iPhone` (or `Mac`)
5. Add **Show Notification** with the text *Added to ToDo*.

What arrives: shared text becomes the task (first line) with the rest in the description; a shared link becomes *Read example.com/page* with the link in the description.
Want to choose the name first? Put **Ask for Input** (default answer: Shortcut Input) before *Get Contents of URL* and send that as `title`.

Quick-add words such as `fri` or `#tag` are not read here: tasks arrive in the Inbox as typed, ready to sort.

## Outlook add-in

Adds an **Add to ToDo** button to an open email in Outlook on Windows (classic and new), Mac and the web.
It suggests the subject as the task name (without *RE:* / *FW:*), and puts the sender, date and, if you leave the box ticked, the email text in the description.

Install it once per mailbox (it then shows up in every Outlook for that mailbox):

1. Open `https://aka.ms/olksideload` in a browser signed in to that mailbox (or in Outlook: *Get Add-ins* → *My add-ins*).
2. Under **Custom Addins** choose **Add a custom add-in → Add from URL** and enter
   `https://<your server>/outlook/manifest.xml`
3. Open an email, press **Add to ToDo** (on the ribbon, or under *Apps* / *…* in new Outlook and on the web) and paste a share key the first time.

Notes:
- A work mailbox can have custom add-ins turned off by IT. If *Add a custom add-in* is missing, ask IT whether it can be allowed (or deployed for you through the Microsoft 365 admin centre with the same manifest URL).
- The office computer must reach your ToDo server (it already does for sync).
- The add-in only reads the email you open, and only when you press the button. It talks to your own server and nowhere else (apart from loading Microsoft's `office.js`).

## Windows and Android share sheet

Install the web app (Edge or Chrome: *Install ToDo* in the address bar menu). It then appears in the system share sheet as **ToDo**.
Sharing opens ToDo with the task line filled in and the text or link ready for the description; press `Enter` to add it.
iPhone and iPad don't offer this to web apps, so use the Shortcut there.

## For other tools: the API

```http
POST /api/share
Authorization: Bearer <share key>
Content-Type: application/json

{ "title": "Call Anna back", "notes": "About the lease", "url": "https://example.com", "source": "Raycast" }
```

Answers `{ "id": "<task id>" }`. Only `title` is required. `GET /api/share/check` with the same header answers `{ "ok": true }` when the key works.
A share key gets `403` on every other endpoint, and `401` once revoked.
