# Interaction specification

Motion supports orientation and reading across the archive.

| Interaction | Contract |
| --- | --- |
| Hover | The shared 200ms transition serves control feedback. Card lift and other pointer effects require a fine hovering pointer and a mouse event. Touch and pen clear any pending and visible mouse effects. |
| Press | 120–200ms feedback with the shared `.985` scale where there is a dedicated visual target. Every control maintains a usable pointer target. |
| Overlays | Navigation and citation choices use 160–220ms opacity and transform transitions. The citation group opens from the edge facing its trigger. The drawer staggers seven link contents at 40ms intervals and completes the last one by 360ms. Controls can be focused and activated during entrance. |
| State change | Tabs, filters, and theme transitions use the shared timings for their purpose. Persistent state remains readable after any animation completes. |
| Reveal | Reading groups stay opaque throughout their entrance. Section headings rise by 10px over 360ms, and adjacent groups may start 40–60ms apart, up to 180ms. The archive title has one 700ms rise. Its label, credit, and introduction use a gentler movement. |
| Page atmosphere | Ambient page transition completes within 720ms. |
| Displacement | Normal hover translation is no more than 3px. Cards do not scale by default; media may scale up to 1.03. |
| Focus | Keyboard controls use the two themes' shared focus colors. Visible focus stays inside clipped control regions. Icons and selected states identify their purpose through shape, text, or another state cue as well as color. |
| Reduced motion | Starting or switching to `prefers-reduced-motion: reduce` settles readable copy and active effects immediately. Open controls keep their state and focus. |

The home carousel places its 13 photo controls inside the lower edge of the frame. The gap below the frame matches the gaps between the video cards. Coarse pointers get a locally scrollable row with 44 CSS px targets in both dimensions. Keyboard focus keeps its full outline in view and takes priority over the selected photo while the user traverses the row.

The resting and floating headers align the language and theme controls. In the floating state the panel starts 16px below the desktop safe area and 14px below the phone safe area. The header and drawer respect device insets. High-use actions have a 44 CSS px touch target, including the theme and language controls, carousel dots, the concert rail, honors filters, citations, and the wooden fish.

In the concert archive, poster slots loop through dated occurrences. Drag, horizontal wheel input, and Shift+wheel move the rail. Ordinary vertical scrolling and pinch zoom remain browser gestures. The previous, next, and pause controls stay in one place. Keyboard focus, a hidden page, and an offscreen rail suspend drift. A fragment opens the matching occurrence, and reduced motion keeps manual inputs available with a still default. The no-JavaScript archive lists all dates, venues, and statuses with thumbnail images.

Each wooden-fish press keeps its button and focus in place. The mallet drops, compresses the fish and its shadow, then returns to rest within 240ms. Another press starts its own stroke immediately. Muted strikes still move the mallet. Reduced motion keeps the counter and a static highlight. The original audio runs within the user's input gesture, and each new page session begins at zero.

Hash navigation, focus, and history restoration settle the relevant reading group immediately. Concerts supplies a readable startup shell, and the enhanced title enters once. The 404 reason and return links are presented immediately.

The visual language remains fixed across Home, Research, Concerts, and the shared color system: Quiet Atelier, Editorial Archive, Scientific Precision, Warm Paper, and Deep Space. New interactions should be checked against this contract before they are added.
