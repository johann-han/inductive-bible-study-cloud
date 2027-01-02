# In-app Strong's Scripture occurrence search

## Purpose

The Word Study panel can show where a selected Strong's identifier occurs in the published Berean Standard Bible interlinear dataset without sending the user to an external Bible site.

## Data source and scope

The index is generated from the HelloAO Free Use Bible API `bsb-interlinear` dataset:

- Dataset catalogue and endpoint documentation: https://bible.helloao.org/docs/reference/datasets/
- Books catalogue: `/api/d/bsb-interlinear/books.json`
- Chapter records: `/api/d/bsb-interlinear/{book}/{chapter}.json`

The API documentation describes the dataset as the original-language words of the Bible, with explicit Hebrew, Aramaic and Greek language values, transliteration, parsing, Strong's number and BSB gloss. The interlinear tables are public domain. The index does not contain or derive Bible verse text; the Bible Reader loads the selected BSB passage through the existing reader source.

Only a Strong's identifier actually supplied in an interlinear word record is indexed. The language label is copied from that word record; it is never inferred from an H/G prefix. Surface forms, transliteration and parsing remain source fields and are not promoted to verified lemmas.

## Build

Run from the repository root:

```bash
npm run build:strongs-occurrences
```

Optional build settings:

- `HELLOAO_CONCURRENCY` (default 4, maximum 8)
- `HELLOAO_RETRIES` (default 2)
- `HELLOAO_TIMEOUT_MS` (default 30000)
- `HELLOAO_API_BASE` (default `https://bible.helloao.org/api`)

The builder discovers all books and chapter ranges from the dataset catalogue, requests every listed chapter with bounded concurrency, and fails if any chapter cannot be retrieved or parsed. It writes compact occurrence shards grouped by Strong's prefix and first digit. Output is staged and swapped into place only after the full chapter set succeeds; a partial index is never published. It also validates the canonical 66-book order, checks each chapter response's dataset/book/chapter identity, and requires the retrieved word-token total to match the dataset metadata (currently documented as 443,625). Shard filenames and manifest book identifiers are selected from fixed local allowlists rather than copied from API strings.

Files are written to `next-app/public/strongs-occurrences/` and included in the Vite build as static assets. The IBS occurrence lookup loads the manifest and only the shard needed for the selected Strong's number.


## Pull-request preview behaviour

The Render pull-request preview startup runs the same full occurrence-index builder before Vite copies the `next-app/public` assets into the preview bundle. This is guarded by `IS_PULL_REQUEST=true`; normal legacy IBS startup does not build the index or change behaviour. The production next-generation service runs the index builder in its Render build command before its production Vite build. The generated index remains a build artifact and is not stored in Supabase or in a user's study data.

## Indexed fields

Every match retains the canonical book ID, chapter, verse, explicit source language, original-language surface form, transliteration, parsing, and source position. It does not claim that a surface form is a lemma. The list can contain multiple original-language tokens in one verse where the source records multiple occurrences.

## Interpretation and limitations

- The occurrence list reflects the published BSB interlinear dataset and its Strong's assignments; it is not an independent reassessment of every lexical mapping.
- Coverage is limited to the tokens explicitly tagged by the source.
- Different Bible editions can assign different Strong's values to a word; KJV annotations are not silently mixed into this BSB interlinear occurrence list.
- The occurrence list is research navigation, not proof that every occurrence has the same contextual sense. Each verse must be read in context.
- No Open Scriptures material, data, mapping, mirror or derivative is used.
- The existing STEPBible / Tyndale House lexicon remains separately attributed under CC BY 4.0.
