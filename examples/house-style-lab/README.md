# Fictional house style lab

This is a working set of **fictional** Word and PowerPoint examples for testing how Marginalia could create a product from a named house style and a short form. It does not represent RAND, any real sports organization, or an approved document from the local simulations.

## Start here

Open [the cover comparison](previews/cover-review-small.png), then choose one of the six products in [`templates/`](templates/). Each product has an editable `.docx` and `.pptx`. [`halcyon-house-style.dotm`](templates/halcyon-house-style.dotm) is a macro-free Word template example based on the long Policy Study. The matching `.docx` is the version Marginalia can use today.

| Fictional organization | Short | Medium | Long |
| --- | --- | --- | --- |
| Halcyon Policy & Analysis | Decision Note | Research Brief | Policy Study |
| Crownline Sports Research | Game Note | Season Brief | Coordination Review |

The short and medium Word products use pale, full-page watermarks with dark editable title text. The long Word products use dark full-page art with white editable title text. Every presentation opens with a full-bleed dark cover and a contrasting title panel. The images contain no text; the title, subtitle, organization, author and date remain editable objects. All covers are examples and should be reviewed with the final title length before release.

## Word form and source process

The Word files have named content controls for title, optional subtitle, authoring organization, lead author, co-authors, coordinating organizations, date, document ID, version, circulation, status and source thread. Circulation offers **Working Level**, **Manager Level** and **Executive** as a Word drop-down. Status is also a drop-down. The document record repeats these fields where they can be reviewed together. Co-authors and coordinating organizations are currently list text fields; enter multiple names separated by semicolons. `{{Body}}` marks where Marginalia inserts drafted content.

The files include a real Word endnote as an example and an `Endnote Text` style. Short forms call for a compact note on each material claim. Longer forms use a full first citation and short later citations, with source locators and the date checked. Replace the example endnote with a verified source. The presentation equivalent is a source line on each content slide plus speaker notes and a final source/release slide.

Source threads may suggest a title, author or collaborator. They do not establish approval, authorship, circulation or a source fact. Confirm those fields before sharing. The included sample fill is synthetic.

## Rebuild and check

From the Marginalia repo:

```sh
node examples/house-style-lab/generate.mjs
node examples/house-style-lab/check.mjs
```

The generator uses [`catalog.json`](catalog.json) for product names, sections and the shared field schema. It uses four art files in [`assets/`](assets/). `check.mjs` checks the generated package structure, field controls, endnotes, slide counts and the `.dotm` content type. It does not test Word's macro security or editing controls in Word itself.

## Marginalia integration finding

The New Office file picker in `src/services/blankOfficeFiles.ts` offers these six Word and PowerPoint products when they are in `Marginalia/Templates` or bundled with the plugin. Choosing one opens a metadata form. You can enter each field yourself or use **Auto-fill known details** to suggest your name and authoring organization from Settings → How I work, plus today's date. The organization printed on a template is never assumed to be your authoring organization. Title, circulation and status still need your choice, and you must confirm attribution before creating a copy. Optional fields you leave empty are blank in the new file. The original template is unchanged. The form does not infer facts from email or write the document body.

The separate document tool `src/docTools/docxTemplate.ts` can fill named Word controls and `{{Body}}` from explicit fields and drafted content. The sample fill in [`previews/sample-filled-decision-note.docx`](previews/sample-filled-decision-note.docx) exercised that path with all 12 fields. `.dotm` is not a selectable template type. The metadata form does not yet restore its values when you reopen a file.

## Source and art provenance

The product shapes were informed by the local synthetic `halcyon-org-sim-v1` and `chiefs-analysis-email-coordination-sim-v1` examples. Crownline is a new fictional sports research organization, not a copy of the Chiefs or an actual email thread. The art was generated for this lab with these directions: (1) Halcyon full cover: abstract teal research waves, dark open center, restrained copper accent, no words or marks; (2) Halcyon watermark: pale paper, faint teal/copper research waves at top and bottom, clear center, no words; (3) Crownline full cover: abstract stadium field and lights in charcoal/burgundy/gold, dark quiet center, no words or team marks; (4) Crownline watermark: a pale adaptation of the stadium art with a clear center, no words. The final text and panel treatments are Office objects, not baked into the art.
