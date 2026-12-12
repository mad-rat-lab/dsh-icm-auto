# dsh-icm-auto

Automatic long-term memory for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (dsh), stored with [ICM](https://github.com/rtk-ai/icm) in local SQLite files, one per workspace.

With ICM as an MCP server, the model has to *decide* to use its memory. This plugin uses dsh hooks instead, so lookups and saves happen every time.

> **Status: early version (0.2.0).** The unit tests pass, including one with the real ICM and a scripted model. The Memory page was tested in dsh 0.2.2 in a browser. Saving has not yet been tested in long real chats, so check the log (below) at first.

## What it does

**Looks things up before each prompt.** The plugin searches ICM itself and adds the few notes that match (at most 4, about 600 tokens, each note once per chat). After a failed tool call it searches for the error too.

**Saves without growing the chat.** Every 5 prompts or 15 model steps it sends the conversation again as a separate request with one extra instruction: list what is worth remembering. The answer goes to ICM and is then discarded. The instruction, the reasoning and the answer are never written to the chat. Because the request extends the chat's own prefix, a server with prefix caching can reuse what it has already processed.

**Uses a fixed format.** The model answers with one JSON object per line; the plugin checks the fields and writes the note. The JSON is kept with it in ICM (`raw_excerpt`).

| Kind | Format | Kept in |
|---|---|---|
| `preference` | Preference | shared by all workspaces |
| `decision` | ADR: title, status, context, decision, consequences | the workspace |
| `fix` | Code, error, fix, reason trace | the workspace |
| `lesson` | Mistake, correction, rule | the workspace, or shared if it is general |
| `practice` | Practice, reason | the workspace, or shared if it is general |
| `fact` | Source, fact | the workspace |

When a decision is taken again under the same title, only the newest one is shown.

**Learns from mistakes.** When a tool or command fails and then works, a save runs at the next pause instead of waiting for 5 prompts. A `lesson` must quote the output of something that failed, or the user's correction. A `practice` (a good way of working) must quote the user asking for it or approving it. The strongest lessons of a workspace are added to the first prompt of every new chat there, and a failed command triggers a search for its error. General lessons and practices are sorted by area (coding, architecture, video, design, writing, data, or any other word) and shared by all workspaces: a chat gets those of an area the first time a prompt is about it. A note that names the project or one of its files is never shared. The model itself is not trained: it improves only through the notes it is given.

When a failure matches a fix or lesson that was already saved, `repeated-mistake` is written to the log, so you can see whether repeats become rarer.

**Keeps bad notes out.**

- Every item must include an exact quote from the conversation, or it is dropped.
- A preference must quote the user's own words.
- A fact's source must appear in the conversation.
- An item with a missing field is dropped.
- Duplicates are skipped, and so is text that looks like a password, token or key.

**Keeps workspaces apart.** Each workspace has its own database. In dsh's default workspace, where unrelated chats share a folder, each *chat* has its own, so notes there are not seen by other chats. Only the user's general preferences and general lessons are shared: they are kept in two separate databases that are used everywhere and never cleaned up (`sharedPreferences: false` and `sharedLessons: false` turn this off).

**Cleans up.** A database not used for 14 days is deleted, with ICM's backups of it. Sending a prompt in a workspace that has notes counts as use.

Sending a message while a save is running cancels the save; it is tried again at the next pause.

## See and correct what was learned

- **Memory** in the left sidebar opens a page with every memory: shared ones, each workspace, and each chat of the default workspace.
- The notebook icon at the top of a chat opens the same notes beside it, limited to what that chat can use. *Used in this chat* marks the notes the model was given.

Search, filter by kind or area, edit any field, or delete a note (with undo). A note you delete or correct is not saved again in its old form. A chat that was already given the old version still has it in its conversation.

## Install

1. Install [ICM](https://github.com/rtk-ai/icm#install).
2. Add the plugin to your profile (`web`, `desktop`, ...) and restart dsh:

   ```sh
   dsh plugin --profile web add github:mad-rat-lab/dsh-icm-auto
   ```

## Configuration

Every key is optional. In your profile's `cordis.patch.yml`:

```yaml
- id: icm-auto
  config:
    savePrompts: 5         # save after this many prompts...
    saveSteps: 15          # ...or this many model steps
    recallLimit: 4         # most notes added to one prompt
    recallChars: 2400      # and their total size
    lessonLimit: 5         # lessons added to the first prompt of a chat
    scope: workspace       # or `shared`: one database for everything
    sharedPreferences: true # the user's general preferences are used in every workspace
    sharedLessons: true    # general lessons and practices are used in every workspace
    cleanupDays: 14        # delete databases unused for this long; 0 = never
    saveMaxTokens: 8000    # output limit of a save, reasoning included
    saveTimeoutMs: 120000
    binary: icm            # path to ICM; found automatically by default
    db: ''                 # with `scope: shared`: the database file ('' = ICM's default)
```

dsh replaces a row's whole `config`, so list every value you want to change together.

## Check or undo what was saved

Each lookup and save is recorded in `<DSH_HOME>/icm-auto/log.jsonl` (by default `~/.dsh`), with the items that were dropped and why.

Databases are in `<DSH_HOME>/icm-auto/stores/`; `store.json` in each folder names its workspace.

```sh
icm --db <folder>/memories.db --no-embeddings recall "database"
icm --db <folder>/memories.db forget <id>
```

Deleting a folder forgets that workspace. If you also run ICM as an MCP server, notes the model saves through it go to ICM's own default database, which this plugin neither reads nor cleans unless you set `scope: shared`.

## Privacy

Notes stay in the local ICM database. A save sends the conversation to the model provider **the chat already uses**; with a cloud model that is one more billed request. The secret filter is a safety net based on patterns, not a guarantee.

## Limits

- The hooks always run, but the model still decides what is worth saving.
- Search is by keyword (`--no-embeddings`), so a note worded very differently can be missed.
- Only main chats are covered, not subagents.
- dsh is in preview and its plugin API changes between releases. Built for dsh 0.2.2.

## License

MIT. Not affiliated with DeepSeek or the ICM project.
