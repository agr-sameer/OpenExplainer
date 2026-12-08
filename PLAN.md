# Design

topic or trend → research → hooks → script → critic → draft (voice per beat → master clock →
AI graphics anchored to words → footage search, visual slicing, crop) → review and approval →
editable timeline → Remotion master → delivery encode + QC

- The model proposes; code validates. Every model step has a fallback or a clear error.
- One GPU consumer at a time: LLM → unload → voice → vision → unload → render.
- Preview and export use the same React composition.
- Rebuilding keeps your shots, filters and added layers.

Next candidates: music beat-snapping of cuts, A/B export of two hooks, more graphic types (map, org chart),
reading post analytics back into topic and hook choice.
