# Interaction specification

Motion supports orientation and reading across the archive.

| Interaction | Contract |
| --- | --- |
| Hover | The shared 200ms transition serves control feedback. Card lift, poster tilt, and other pointer effects require a fine hovering pointer and a mouse event. Touch and pen clear any pending and visible mouse effects. |
| Press | 120–200ms feedback with the shared `.985` scale where there is a dedicated visual target. Every control maintains a usable pointer target. |
| Overlays | Navigation, citation choices, and the lightbox use 160–220ms opacity and transform transitions. The citation group opens from the edge facing its trigger. The drawer staggers seven link contents at 40ms intervals and completes the last one by 360ms. Controls can be focused and activated during entrance. |
| State change | Tabs, filters, and theme transitions use the shared timings for their purpose. Persistent state remains readable after any animation completes. |
| Reveal | Section and content reveals use the short shared stagger. The archive hero keeps its existing 700ms title rise. |
| Page atmosphere | Ambient page transition completes within 720ms. |
| Displacement | Normal hover translation is no more than 3px. Cards do not scale by default; media may scale up to 1.03. |
| Focus | Keyboard controls use the two themes' shared focus colors. Visible focus stays inside clipped control regions. Icons and selected states identify their purpose through shape, text, or another state cue as well as color. |
| Reduced motion | Starting or switching to `prefers-reduced-motion: reduce` settles readable copy and active effects immediately. Open controls keep their state and focus. |

The coarse-pointer carousel keeps the 13 photo targets in one locally scrollable row. Each target is 44 CSS px in both dimensions. The current image’s control stays in view during autoplay unless the user is traversing the row with the keyboard. Keyboard focus takes priority until it leaves the row, when the current control is brought into view. Both are handled within the row's horizontal scroll position.

The header and drawer respect device safe-area insets. The lightbox follows the visible viewport while keeping close, image navigation, and caption positions inside the safe area. The site's minimum 44 CSS px touch target applies to the high-use actions in these surfaces, the theme and language controls, carousel dots, honors filters, citations, and the wooden fish.

The visual language remains fixed across Home, Research, Concerts, and the shared color system: Quiet Atelier, Editorial Archive, Scientific Precision, Warm Paper, and Deep Space. New interactions should be checked against this contract before they are added.
