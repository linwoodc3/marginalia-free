# State Media Monitor Global Dataset 2026

Version 2026.1
Author: Marius Dragomir (ORCID 0000-0003-2078-348X), Media and Journalism Research Center (MJRC)
Licence: Creative Commons Attribution 4.0 International (CC BY 4.0)
Website: https://statemediamonitor.com
Contact: mjrc@journalismresearch.org

## About the dataset

The State Media Monitor dataset classifies state and public media worldwide by who funds them, who owns and governs them, and who controls their editorial line. Each entry is placed in one of the seven categories of the State Media Matrix. The dataset underpins the annual State Media Monitor Global Study and the regional overviews published on statemediamonitor.com, where every entry has a profile.

This version holds the 2026 edition with the classification history of every entry from 2022 to 2026. The 2025 version of this record contained documentation only; from 2026 the data files are deposited with each edition.

## Files

- SMM_Global_Dataset_2026.csv: the data, one row per entity (UTF-8, comma-separated).
- SMM_Global_Dataset_2026.xlsx: the same data, with a summary, the categories and the codebook.
- SMM_Global_Dataset_2026_codebook.csv: definitions of the variables and the categories.
- SMM_Global_Dataset_2026_README.pdf and SMM_Global_Dataset_2026_README.md: this document.

## Coverage

The 2026 cycle maps 588 active entries in 168 jurisdictions. The files have 649 rows: the 588 active entries and 61 entries that left the mapping between 2023 and 2026, kept in the cycles in which they were mapped. Each entry is classified for five cycles, 2022 to 2026.

|  | 2022 | 2023 | 2024 | 2025 | 2026 |
|---|---|---|---|---|---|
| Entries | 595 | 595 | 602 | 605 | 588 |
| Non-independent | 491 | 494 | 506 | 512 | 493 |
| Non-independent share | 82.5% | 83.0% | 84.1% | 84.6% | 83.8% |

## Unit of observation

Each row is an entity: a media organisation counted once across all of its television and radio channels, print titles and online outlets. Since 2022, operators have been counted as entities rather than by the number of channels or assets they hold. Where state media are run by a single government body, they are counted as one entity.

## The State Media Matrix

Every entry is assessed against three criteria:

- Funding: whether the entry is predominantly state-funded, meaning direct state support of at least half of its annual budget.
- Ownership and governance: whether the state owns the entry or appoints the majority of its governing body on political grounds.
- Editorial control: whether the state, or actors linked to it, control the editorial line, or journalists can take editorial decisions independently.

A safeguard counts only where it is applied in practice. The combination of the three criteria places each entry in one of seven categories:

| Code | Category | Funding | Ownership and governance | Editorial line | 2026 |
|---|---|---|---|---|---|
| SC | State-Controlled | Predominantly state-funded | State-owned or state-appointed | Controlled | 367 |
| CaPu | Captured Public or State Managed/Owned | Not established | State-owned or state-appointed | Controlled | 79 |
| CaPr | Captured Private | Either | Privately owned | Controlled | 47 |
| IP | Independent Public | Not predominantly state-funded | Free of state control | Independent | 18 |
| ISF | Independent State-Funded | Predominantly state-funded | Free of state control | Independent | 15 |
| ISFM | Independent State-Funded and State-Managed | Predominantly state-funded | State-owned or state-appointed | Independent | 50 |
| ISM | Independent State-Managed | Not predominantly state-funded | State-owned or state-appointed | Independent | 12 |

## Sources

Evidence is collected in three tiers: annual reports, financial statements and legal acts; media reports, NGO reports and academic studies; and interviews with experts and insiders, investigative reporting and, in selected countries, content analysis during politically sensitive periods.

## How changes are recorded

- Each cycle column holds the entry’s classification in that cycle, including corrections made in later reviews.
- "Removed" marks the cycle in which an entry left the mapping. The variables removal_reason and removal_detail give the reason. Removal for lack of verifiable evidence does not mean that the entry became independent.
- Renamed entities are kept as one record, with earlier names in former_names.
- When entities merged, the surviving entity continues its record and the absorbed one is kept as a separate removed record.
- Identifiers (smm_id) are stable and will be kept in later editions.

## Changes from 2025 to 2026

Between the 2025 and 2026 cycles, 14 entries were added (including the Public Broadcasting Service in the United States, which returned after a year out of the mapping), 31 left the mapping and 45 were reclassified. Of the 31 removals, 9 followed a reassessment after a change of government, 8 lacked sufficient evidence of ownership or control, 5 were mergers, 4 were closures or inactive outlets, 4 fell outside the scope of the database and 1 has no recorded reason.

## Comparability with earlier publications

Historical figures may differ slightly from those in earlier editions and in some regional overviews, which report totals as recorded at the time. The 2025 Global Study, for example, reported 606 entries for the 2025 cycle; this dataset records 605.

## Limitations

- Media systems change faster than any annual review. Classifications reflect the evidence available at the close of each regional review; later developments are assessed in the next cycle.
- A small number of 2026 classifications are provisional, as noted in the regional overviews.
- In closed systems where ownership is opaque, the mapped entries are a verified minimum of state influence.
- No removal reason was recorded for 17 entries removed in earlier cycles.

## Licence and citation

The dataset is released under the Creative Commons Attribution 4.0 International licence (CC BY 4.0).

To cite this edition: Dragomir, M. (2026). State Media Monitor Global Dataset 2026 (Version 2026.1) [Data set]. Media and Journalism Research Center (MJRC). Zenodo. Use the version DOI shown on the Zenodo page of this edition.

To cite the dataset across editions, use the concept DOI, which always resolves to the latest edition: https://doi.org/10.5281/zenodo.17219014

## Version history

- 2025.1 (28 September 2025): documentation of the 2025 edition; data available on statemediamonitor.com.
- 2026.1 (November 2026): the 2026 edition, with data files and the classification history from 2022 to 2026.
