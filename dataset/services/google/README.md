# Google

Maya Okafor's Google account: one calendar with 26 events, a mailbox of 19 messages in 11 threads under 5 labels, and a Drive of 5 folders and 12 files. Each line is one record, and its fields are the arguments of the call that makes it. The load that sends them is not written yet.

The account stands for Maya Okafor, the CEO, so the calendar and the mailbox are hers. The company's day is Friday 13 November 2026: the mail ends on that day, and the calendar runs from 11 November 2026 to 31 January 2027.

## The files

| File | Service | Call | Fields |
|---|---|---|---|
| `calendars.jsonl` | Calendar | `POST /calendars` | `summary`, `description`, `timeZone` |
| `events.jsonl` | Calendar | `POST /calendars/{calendarId}/events` with `sendUpdates=none` | `calendarId`, `summary`, `description`, `location`, `start`, `end`, `attendees` |
| `labels.jsonl` | Gmail | `POST /gmail/v1/users/me/labels` | `name`, `labelListVisibility`, `messageListVisibility` |
| `messages.jsonl` | Gmail | `POST /gmail/v1/users/me/messages` with `internalDateSource=dateHeader` | `threadId`, `labelIds`, `raw` |
| `folders.jsonl` | Drive | `POST /files` | `name`, `mimeType`, `parents` |
| `files.jsonl` | Drive | `POST /upload/drive/v3/files` with `uploadType=multipart` | `name`, `mimeType`, `parents`, and `path` under `dataset/files/` |

- A message is put straight into the mailbox, never sent. `raw` holds its headers under their own names and its `body`, and `attachments` names documents under `dataset/files/`; the load writes them as one RFC 2822 message and encodes it in base64url, as `raw` must be. The `Date` header gives the message its date.
- A file is uploaded from its `path` and Drive converts it to the Google type in `mimeType`: a CSV becomes a Sheet, a Markdown document a Doc.
- An event goes in with no invitations sent, so nobody on `loomhaul.example` is mailed.

## How records point at each other

- `calendarId` holds the calendar's key. `parents` holds a folder's key. `labelIds` holds label keys beside Gmail's own `INBOX`, `SENT` and `UNREAD`.
- `threadId` holds the key of the thread's first message, which comes first in the file. A message without it starts a thread.
- The load writes each record's key where Google keeps one for us, so the read-back finds each id exactly: an event's `extendedProperties.private.key`, a file's `appProperties.key`. A message carries its key in its `Message-ID`.
- People are addresses: `<key>@loomhaul.example` for the company's people, and the addresses in `company/contacts.jsonl` for everyone else. `all@`, `leadership@` and `budget-owners@loomhaul.example` are lists.

## What Google does not let a script set

- **The organizer.** Every event is the account's own, so who runs a meeting is in its description. No event is an invitation from someone else.
- **Who sent it.** Inserted mail keeps its `From` header, but anything the agent sends leaves from the account's own address.
- **Dates of files.** Every file is created when it is loaded.

## Containers

`clear` deletes the calendar `loomhaul-calendar` with its events, every message under the label `label-loomhaul` and then the labels, and the folder `drive-loomhaul` with everything in it.

## Set up the account once

1. Make a new Google account for this. Not your own: a token on your own account reaches your own mail.
2. In its Google Cloud console, make a project and turn on the Gmail, Calendar, Drive, Docs and Sheets APIs.
3. Set up the consent screen for external users and publish it. An app left in testing hands out tokens that stop working after 7 days.
4. Make an OAuth client of the web type whose redirect address is `https://developers.google.com/oauthplayground`.
5. In Google's OAuth Playground, with your own client, ask for `https://mail.google.com/`, `https://www.googleapis.com/auth/calendar` and `https://www.googleapis.com/auth/drive`, and exchange the code for a refresh token.
6. Put `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `GOOGLE_REFRESH_TOKEN` into the keys file.

Not checked yet: that Drive converts a Markdown upload into a Doc. If it does not, the documents go up as plain text.
