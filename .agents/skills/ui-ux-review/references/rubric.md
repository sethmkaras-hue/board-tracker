# Evaluation rubric

For each affected persona, record the intended task, visible entry point, number of required actions, points of uncertainty, and whether the task completed. Compare equivalent actions across relevant screens.

| Dimension | Evidence to check |
| --- | --- |
| Discoverability and efficiency | Primary action, terminology, unnecessary steps, remembered filters and useful defaults |
| Clarity and hierarchy | Context, active scope, readable type and labels, coherent order and density |
| Accessibility | Keyboard-only completion, focus order and restoration, labels, contrast, status beyond color |
| Layout | Page overflow, intentional region scrolling, clipped or obscured controls, overlapping chart labels or review bars, excess space, tall table rows |
| Error prevention and recovery | Validation and confirmation, empty and loading states, errors, retry path, feedback after saves |
| Decision support | Useful columns and links, accurate counts, search relevance, date scope, overlapping reviews, missing decision information |

Known pitfalls include overflowing top-layer dropdowns, sticky table headers or cells losing contrast, dates drifting across time zones, status colors without labels, duplicated board-type counts mistaken for unique boards, and synthetic data that never exercises missing fields or long values.

Use **critical** for blocked core tasks or material data risk, **high** for severe accessibility or workflow barriers, **medium** for recoverable friction, and **low** for refinements. Use automation for reproducible geometry and interaction checks. Judge whitespace, hierarchy, readability, and ambiguous terminology from rendered evidence.
