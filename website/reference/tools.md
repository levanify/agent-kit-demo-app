# Every agent tool

What an agent can do in each product over MCP, in the words of the product. This list was read from the running servers by `scripts/list-tools.ts`. **Bold** inputs are needed.

An agent that may only read is not offered some of these, and never does more than its person can.

## Office

14 tools. [About Office](/sdks/office)

| Tool | | Inputs |
| --- | --- | --- |
| `search` | Find places across everything you may see. | query, where, type, after, limit, request, seen |
| `fetch` | Read a file, part of one, or a folder. | **id**, what, place, places, filterView, duplicates, split, find, only, draft, revision, since, comparedWith, categories, after, limit, request, seen |
| `download` | Get a link to the Office file, a PDF, a picture, a CSV, a TSV, an ODS, XLS or XLSB copy of a spreadsheet, or a DOC, ODT, RTF or HTML copy of a document. | delimited, **id**, pdfJob, mergeJob, slides, **format**, place, width, numbersOnly, toRefresh, revision, draft, after, limit, request, seen |
| `open` | Show a file beside the conversation. | **id**, place, draft, request, seen |
| `upload` | Get an address to send a file to. | **name**, **size**, in, **changeId**, request, seen |
| `create` | Make a spreadsheet or deck or document or folder. | delimited, **type**, **title**, in, from, comparedWith, cameFrom, asNew, **changeId**, request, seen |
| `edit` | Apply edits together, or none of them. | **id**, draft, **baseRevision**, exactRevision, reliedOn, **edits**, **changeId**, **request**, **seen** |
| `undo` | Take back a change, or everything one request did. | **of**, **changeId**, request, seen |
| `restore` | Go back to an old version, or bring something back from the bin. | **id**, revision, **baseRevision**, **changeId**, request, seen |
| `merge` | Merge a draft, or list its conflicts. | **id**, **draft**, review, **baseRevision**, close, **changeId**, request, seen |
| `share` | Give, change or remove access, or move to another workspace. | **id**, **change**, **changeId**, request, seen |
| `delete` | Move to the bin for 30 days. | **id**, **changeId**, request, seen |
| `decide` | Approve a request, or choose numbers in a review. | **id**, **decisions**, **changeId**, request, seen |
| `session` | Inspect or control a live deck presentation explicitly shared by this user, or share a live slide selection or Share a live document selection or fold headings in a private view with document.collapse or Share a live spreadsheet selection or save private views with spreadsheet.filterView. | **id**, **changeId**, request, seen, **command** |

## Sites

13 tools. [About Sites](/sdks/sites)

| Tool | | Inputs |
| --- | --- | --- |
| `get_guide` | How to build a site here. | topic |
| `list_sites` | The sites shared with this connection's person, most recently changed first, with their addresses, versions and who changed them last. |  |
| `get_site` | Everything about one site except file contents: files, collections and who may do what, sources and their last result, recent versions, addresses. | **site** |
| `create_site` | Make a new site from files, from a starter, or from a starter with your files on top. | **name**, files, starter |
| `publish_site` | Make a version of a site live for everyone who can open it. | **site**, version |
| `get_upload_link` | A one-use link to send a whole folder from your shell, so the files do not pass through you. | **site**, **base_version**, mode, **message** |
| `get_download_link` | A short-lived link to a site as a .tar.gz, to work on it in your shell, back it up or move it to another server. | **site**, version, include_data |
| `trash_site` | Take a site down at once, for everyone. | **site** |
| `read_files` | Read or search the files of a site. | **site**, version, paths, search, offset, limit |
| `edit_files` | Change files of a site and save the result as a new draft version. | **site**, **base_version**, **message**, **changes** |
| `query_data` | Read documents from one collection of a site, filtered, sorted and in pages. | **site**, **collection**, where, order_by, direction, limit, cursor |
| `write_data` | Create, update, replace, upsert or delete documents in a site's collections. | **site**, **writes** |
| `refresh_source` | Fetch one of the site's sources now instead of waiting for its schedule, and store the result in its collection, replacing what the last fetch stored. | **site**, **source** |

## Tables

58 tools. [About Tables](/sdks/tables)

| Tool | | Inputs |
| --- | --- | --- |
| `list_bases` | The bases this person can open, newest change first. |  |
| `create_base` | Make an empty base. | **title** |
| `rename_base` | Give a base another name. | **base**, **title** |
| `duplicate_base` | Make a copy of a base with its records and files. | **base**, **title** |
| `read_base` | The tables with their fields and views, and the forms, pages (as "dashboards") and workflows. | **base** |
| `read_records` | Records of a table, found by view, filter, search or ID. | **base**, **table**, view, filter, search, sorts, ids, fields, after, limit |
| `summarize_records` | Count records or take the sum, average, min or max of a field, whole or split by another field. | **base**, **table**, view, filter, search, by, measure |
| `list_edits` | What edit_base can do, each with an example. | names |
| `list_functions` | The functions a formula field can use, each with an example and what it gives. |  |
| `edit_base` | Make a batch of edits, completely or not at all. | **base**, **revision**, **edits**, **says**, changeId |
| `import_csv` | Make a table from CSV text with headings in the first line. | **base**, **name**, **csv**, changeId |
| `export_csv` | A table as CSV text, whole or as one view shows it. | **base**, **table**, view |
| `add_file` | Add a file to a files field of a record, after the files it has. | **base**, **table**, **record**, **field**, **name**, **content**, changeId |
| `import_excel` | Make a table from each sheet of an .xlsx file, with headings in the first row. | **base**, **excel**, sheet, changeId |
| `import_records` | Bring rows of CSV or Excel into a table that is there already: add them, or change the records that match. | **base**, **table**, csv, excel, sheet, columns, match, preview, changeId |
| `read_file` | The content of a file that read_records shows: as text if it is text, else as base64. | **base**, **file** |
| `export_excel` | An .xlsx file, its bytes in base64: one table as a view shows it, a whole table, or every table with a sheet for each. | **base**, table, view |
| `export_base` | The whole base as a file for import_base. | **base** |
| `import_base` | Make a new base from a file of export_base. | **file**, title |
| `undo_change` | Take back one change of this person or their agents. | **base**, **change**, changeId |
| `restore_version` | Put the whole base back as it was at a revision, also what other people changed since. | **base**, **revision**, changeId |
| `base_history` | Who changed what, newest first. | **base**, before |
| `try_workflow` | What a workflow would do, step by step, for one record or with some JSON. | **base**, **workflow**, record, data |
| `run_workflow` | Run a workflow with "when": "pressed" on some records, as a person does with a button. | **base**, **workflow**, records |
| `workflow_runs` | What workflows did lately, newest first: each step, how long it took in milliseconds, what went wrong and what still waits to be sent. | **base**, workflow |
| `run_ai_field` | Have AI write an AI field, for the blank records unless you say otherwise. | **base**, **table**, view, filter, search, **field**, records, all |
| `ai_waiting` | Which records wait for AI, what went wrong in others, and how much of the limit for today is used. | **base** |
| `cancel_ai` | Take back what still waits for AI in one field, and clear its problems. | **base**, **table**, **field**, records |
| `record_history` | Who changed which field of one record, from what to what, newest first. | **base**, **table**, **record**, before, limit |
| `read_trash` | Tables, records, fields and views that were deleted in the last 30 days, with who and when. | **base**, after, limit |
| `bring_back` | Put things from the trash back where they were, with their values and links. | **base**, **items**, changeId |
| `record_comments` | The comments on a record in threads, and the people of this base. | **base**, **table**, **record** |
| `add_comment_file` | Comment on a record with a file, or add the file to a comment of this person. | **base**, **table**, **record**, comment, text, replyTo, **name**, **content**, changeId |
| `read_notifications` | What this person was told, newest first: comments that mention them, answers to them, comments on records they watch or made, records they were put in and changes of records they watch. | unread, after, limit |
| `mark_notifications_read` | Mark what this person was told as read. | ids, all |
| `notification_settings` | What this person does not want to be told about, and whether they get emails about the rest. |  |
| `set_notification_settings` | Change what this person is told about, in all of their bases. | off, email |
| `watch_record` | Watch a record for this person, or stop. | **base**, **table**, **record**, on |
| `make_webhook` | A new address that sets off a workflow with "when": "webhook". | **base**, **workflow** |
| `set_secret_header` | Keep a header with a key or password, such as Authorization, for everything the workflows of this base send to one host. | **base**, **host**, **name**, **value** |
| `set_form_password` | Ask for a password before a form shows its questions, or take the password away. | **base**, **form**, **password** |
| `list_connections` | What the steps "app", "email" and "send" of workflows can reach here: the services with their fields and what a connection to each needs, the connections of this base, the hosts this server sends to, and whether it can send email. | **base** |
| `set_connection` | Keep a connection to Slack, Teams, Discord, Google Chat, Jira, GitHub, Linear or Notion under a name, for the workflow step "app". | **base**, **name**, **app**, address, account, token |
| `remove_connection` | Take a connection away. | **base**, **name** |
| `add_change_webhook` | Have every change of a base sent to an address, as it happens and in order: which records were added, changed or deleted, which fields changed with their new values, and new comments. | **base**, **address**, table, kinds |
| `list_change_webhooks` | Who hears about changes of a base, how many reports still wait, what went wrong, and why one stopped. | **base** |
| `remove_change_webhook` | Stop sending changes to an address. | **base**, **hook** |
| `find_duplicates` | Groups of records with the same values in all of the fields you name. | **base**, **table**, view, filter, search, **fields**, loose, after, limit |
| `preview_replace` | What replace_text would change, without changing it. | **base**, **table**, view, filter, search, fields, **find**, **replace**, matchCase, whole, after, limit |
| `replace_text` | Find text in the records of a table, a view or a filter, and replace it. | **base**, **table**, view, filter, search, fields, **find**, **replace**, matchCase, whole, **revision**, changeId |
| `list_view_links` | The links that show a view of this base to anybody who has them, without an account. | **base** |
| `share_view` | Make a link that shows one view to anybody who has it, without an account. | **base**, **table**, **view**, password, ends, csv |
| `change_view_link` | Change the password, the end or the CSV download of a link. | **base**, **link**, password, ends, csv, newAddress |
| `remove_view_link` | Remove a link to a view. | **base**, **link** |
| `list_synced_tables` | The tables of a base that are filled from elsewhere, with their last update and last problem. | **base** |
| `add_synced_table` | Add a table that is filled from a view of another base, or from a CSV address, and that follows it. | **base**, **name**, view, csv, keeps |
| `change_synced_table` | Change where a synced table is filled from, or how, and update it. | **base**, **table**, view, csv, keeps |
| `update_synced_table` | Bring a synced table up to its source now, without waiting for its next time. | **base**, **table** |

## Whiteboard

44 tools. [About Whiteboard](/sdks/whiteboard)

| Tool | | Inputs |
| --- | --- | --- |
| `list_boards` | The boards this person can open, newest change first, with their stars and the folders they are in. | text, folder, starred, after |
| `create_board` | Make an empty board. | **title** |
| `read_board` | What is on a board, as data: frames, connectors and comments with their IDs and places on the board. | **board**, region, ids, text, tag, after, version |
| `list_comments` | The comments on a board with their replies and reactions, the oldest first: only the open ones, unless you ask for others. | **board**, which |
| `list_edits` | Every edit that edit_board takes, with what it does and an example. | names |
| `edit_board` | Change a board with a batch of edits, which happens completely or not at all. | **board**, **revision**, **edits**, **says**, changeId |
| `undo_change` | Take back one change that this person or their agents made. | **board**, **change**, changeId |
| `board_history` | Who changed what, newest first. | **board**, before, author |
| `rename_board` | Give the board another name. | **board**, **title** |
| `duplicate_board` | Make a new board from this one, or from an earlier version of it. | **board**, **title**, version |
| `list_versions` | The named versions of a board, newest first, and the revision it is at now. | **board** |
| `name_version` | Name a moment of the board so that people find it again, such as before a large change. | **board**, **name**, version |
| `compare_versions` | What changed between two revisions of a board, in plain words. | **board**, **from**, to |
| `restore_version` | Put the frames and connectors back as they were at an earlier revision. | **board**, **version**, **revision**, changeId |
| `read_meeting` | The shared timer, the vote and the private notes on a board. | **board** |
| `set_timer` | Start, pause, resume or stop the timer that everybody on the board sees. | **board**, **do**, seconds |
| `start_vote` | Let people vote with dots on some frames. | **board**, **frames**, each |
| `close_vote` | End the open vote and get the totals. | **board**, **vote** |
| `start_private_notes` | From now on each person writes new notes for themselves alone. | **board** |
| `write_private_note` | Write a note for your person that nobody else can read before the reveal, while private notes are on. | **board**, id, **x**, **y**, **words** |
| `delete_private_note` | Delete a private note that you wrote, before the reveal. | **board**, **note** |
| `reveal_private_notes` | Put all private notes on the board, where everybody can read them, and end the private notes. | **board** |
| `look_at_board` | See the board as people see it: a PNG picture of all of it, of one region or of some frames with what is around them. | **board**, region, ids, size, version |
| `check_board` | Find what is wrong with how a board looks: frames that overlap, stick out of their parent or lie far from the rest, labels that do not fit or are hard to read, connectors that run through frames or lie on each other, formulas without a result, and as a hint pictures and charts without a description and sections without a title, which only their maker can put right. | **board**, region, ids |
| `plan_layout` | Where a layoutFrames edit would put frames, without changing the board: their new places on the board, the swimlanes that would get larger, the names that would come above groups and the connectors that would change. | **board**, **ids**, **layout**, by, direction, columns, gap, hold, into |
| `export_file` | A file of the board for people: a PDF, a PowerPoint file (pptx) with shapes that can be edited, an SVG, a JPEG picture, one table as CSV with the results of its formulas, all texts as CSV (texts: a line for each, with its kind, section, tags and author), or a board file for open_board_file. | **board**, **format**, ids, region, pages, clear |
| `read_picture` | The original file of a picture on the board, in base64 as "data", with its size in dots, its description and the part that shows if it is cropped. | **board**, **frame** |
| `open_board_file` | Make a new board from a board file. | **file**, title |
| `import_file` | Put an Excalidraw drawing, a table, or a Word, Excel or PowerPoint file on a board, as one change that people can undo. | **board**, **kind**, **source**, slides, sheet, range, label, formulas, x, y, changeId |
| `upload_picture` | Keep a PNG, JPEG, GIF or BMP picture of at most 2 MB for 15 minutes. | **data** |
| `remove_hidden_part` | Take the part that a crop hides off the board, as one change that can be undone. | **board**, **revision**, **frame**, changeId |
| `list_templates` | Layouts to start from, such as a kanban board or a flowchart, and the ones this person has kept. |  |
| `insert_template` | Put a template on a board as one change. | **board**, **revision**, **template**, at, changeId |
| `save_template` | Keep frames of a board, with all that is in them and the connectors on them, to use again on any board. | **board**, **frames**, **title** |
| `delete_template` | Delete a template that this person has kept. | **template** |
| `list_people` | Who can open a board: their IDs, names and roles, and whether they have it open now. | **board**, after |
| `show_reaction` | Let an emoji float up at a place on the board, with your name beside it. | **board**, **emoji**, **at** |
| `show_place` | Ask everybody who has the board open to look at some frames or a region, such as what you have just made. | **board**, ids, region |
| `clear_vote` | Take a vote off the board with all its ballots and totals. | **board**, **vote** |
| `file_board` | Star a board or put it in a folder, in the list of this person alone. | **board**, starred, folder |
| `change_folder` | Add, rename or remove a folder in which this person sorts their own boards. | **do**, folder, name |
| `trash_board` | Put a board in the trash. | **board** |
| `list_trash` | The boards in the trash that this person owns, newest first. | after |
| `bring_back_board` | Take a board out of the trash. | **board** |

## Brain

6 tools. [About Brain](/sdks/brain)

| Tool | | Inputs |
| --- | --- | --- |
| `search` | Find what the team knows: claims with their sources, matching passages of the original emails, meetings and documents, and the people, companies and projects involved. | brain, query, history, limit |
| `open` | Read one thing in full. | brain, **id** |
| `related` | Walk the graph. | brain, **from**, to, hops |
| `feed` | Give the brain originals to keep: emails, meeting notes or transcripts, documents, or a note of who met whom. | brain, **items** |
| `feeding_plan` | For scheduled or requested feeding runs. | brain, check, done |
| `correct` | When the user says something the brain claims is wrong or out of date. | brain, **claim**, text, wrong, why |

## Memory

3 tools. [About Memory](/sdks/memory)

| Tool | | Inputs |
| --- | --- | --- |
| `recall` | Search what the user and their AI agents did and said before, on any platform. | query, id, project |
| `remember` | Save one lasting fact for all of the user's AI agents: a preference, something about the user, a project decision or deadline. | **text**, kind, project, replaces |
| `forget` | Stop using a remembered fact, when the user asks for that. | **id** |
