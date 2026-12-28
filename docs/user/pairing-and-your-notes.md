# Working with AI, and with the notes you already have

**Marginalia is about pairing people with AI.** AI now does real parts of research, writing, and review. How people and AI share that work is still being worked out, in classrooms and in offices alike. Marginalia is built to make the pairing visible and teachable: you set the question, the AI does the heavy reading and drafting, you check the basis, and you decide.

## How the pairing works

- **You frame the work.** You say what you need, who it is for, and what counts as good.
- **The AI does a first pass.** It reads, compares, drafts, and proposes changes in the margin. It does not change your file until you accept.
- **You check.** Cited passages, tracked changes, and "what was and was not checked" notes let you test the work instead of trusting it.
- **You judge.** The final call, and the credit and responsibility for it, stay with you. [Credit and citation](credit-and-citation.md) shows how to say what the AI did.

This applies in learning as well as work. A student can ask the AI to explain its reasoning, then rebuild it. A manager can see which parts of a draft the AI wrote and which a person decided. The aim is that each side does what it is best at, and that you can tell which is which.

## It fits the Obsidian vault you already have

Marginalia is an Obsidian plugin. It works inside your vault and on your notes as they are. It does not ask you to move to another tool or change how you write.

- **Your notes stay plain files.** Markdown, folders, links, tags, and properties are left as you made them unless you approve a change.
- **Ask about your notes.** Search a folder, summarize a set of notes, or find what you wrote on a topic, with the notes cited.
- **Make notes and documents in your vault.** Briefs, reports, and checked drafts are saved next to your work, and links in them open the notes they came from.
- **Nothing is sent without your AI choice.** Notes go only to the AI service you chose. [Privacy and security](privacy-and-security.md) says what is sent.

## Organize notes you already have

If your vault, or notes from another app, have grown messy, Marginalia can help you tidy them without taking the decision away from you.

1. **Read and count first.** Marginalia reads your notes and reports what it finds. Nothing changes yet.
2. **Get a reorganization plan.** Choose a ready-made layout, or let the AI sort your notes into folders. Before anything moves, you see a picture of your folders as boxes sized by how many notes each holds, now and as planned, and each folder with its note count, sample notes with the reason each was placed there, and how many notes will connect to others in Graph view.
3. **Change the plan.** Rename folders, turn some off, and add your own rules like "invoice -> Finance". 
4. **Back up, then move.** Your originals are copied and the copy is checked. Notes arrive in a holding folder first, so you can look around before they take their places.
5. **Get a report and a way back.** A saved note lists what moved, what stayed, and what did not carry over, and one command undoes the move. Two options, on by default for the table and off for the map notes, help you see the result in Obsidian: a Base table of the moved notes, and a map note in each folder that links to its notes and subfolders, so Graph view draws your folder tree instead of loose dots.

To bring notes in from another app, use the [Move to Obsidian](https://marginalia-plugin.com/move-to-obsidian) guide. To tidy the vault you already use, choose your own vault as the source.

Reorganizing is available in every plan. The AI you connect does the sorting and writing of the plan; your choice of AI service sets its quality and cost.

## Check your vault first

Run **Check my vault** (Cmd+P or Ctrl+P). It needs no AI and changes nothing. It opens with one sentence on what it found, then lists only the groups that have something: links that go nowhere, notes that connect to nothing, empty notes, identical notes, tags used once, and notes named with different date formats. Open a group to see examples, and click one to open the note. From there you can plan a reorganization or add map notes.

## Choose a method, or keep your own

Your own folders are the default. If you want a method, **More ways to organize** offers PARA, Zettelkasten, Maps of Content, Johnny.Decimal areas, Getting Things Done, and a hybrid. Each sorts by keywords in the title, folder and tags, tells you why it placed each note, and sends what it cannot place to an inbox folder. These are established methods, not rankings of the best way to organize. You can mix them by editing the plan.

## See any folder in Bases and Graph view

You do not have to move anything to get this. Run the command **Add a Base and Graph map to a folder** (Cmd+P or Ctrl+P, then type "Graph map") and choose a folder, or the whole vault. Marginalia adds:

- a **Base** file that lists everything in the folder (notes, PDFs, spreadsheets, and other files) by name, type, folder, size, and date, with a second view grouped by folder. Turn on Bases under Settings → Core plugins to open it.
- a **map note** in each folder that links to its files and subfolders and to the folder above it. In Graph view the maps draw your folder tree, so you can see how files and folders connect, including the ones Marginalia made.

This only adds new files. Your existing notes and files are not edited, moved, or renamed, so there is nothing to lose. **Undo a Marginalia move** removes the added files unless you edited them.

When Marginalia reorganizes notes for you, the original notes are first copied into a hidden backup folder in your vault, and the copy is read back to check it is complete.

## What to expect

AI sorting is a proposal, not a verdict. Check a sample of the notes it places, and keep the backup until you are happy. Marginalia says plainly when it is unsure or when it could not read a file.
