# Marginalia and knowledge work

> File names are written with [.] in place of the dot so this file travels unchanged; type a plain dot.

Marginalia ships the suite as an ordinary `knowledge-work-suite/` folder beside
`main.js`. It contains the ten plugins, their references, saved source pages
and portable SQLite helpers. Marginalia discovers the skills from its registry.
The build refreshes this generated folder from `../knowledge-work-plugin-suite/`;
edit that maintained source, rather than the generated copy.

Release packaging and the Obsidian sync helper carry the folder with Marginalia.
A standalone build keeps an already bundled copy when no sibling source exists.
The build stops if neither copy is available. The bundled skills work without
`~/.claude`, `~/.codex`, or a separate suite plugin installation. A chosen
agent runtime may have its own sign-in or executable requirements, but those
do not supply the knowledge-work methods.

## Move together

From the scripts workspace:

```text
node marginalia/scripts/bundle-knowledge-work.mjs
shell prep_move[.]sh --project marginalia --out /tmp/marginalia-with-knowledge-work
```

Run undo on the received bundle before building or installing it. The source
files and nested suite restore together. Personal SQLite databases and manager
records are outside the distribution.

## Move separately if transfer gives trouble

```text
shell prep_move[.]sh --project marginalia --separate-knowledge-work --out /tmp/marginalia-only
shell prep_move[.]sh --project knowledge-work-plugin-suite --out /tmp/knowledge-work-only
```

Restore both bundles. To rejoin them, put `knowledge-work-plugin-suite/` beside
`marginalia/` in the restored scripts workspace and run:

```text
node marginalia/scripts/bundle-knowledge-work.mjs
```

Alternatively, copy the restored suite directory into Marginalia as
`knowledge-work-suite/`. It retains the same structure and contents. Then build
and install/sync Marginalia as usual. These commands prepare local bundles;
they do not reload Obsidian or migrate private records.
