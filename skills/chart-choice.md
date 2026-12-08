---
name: chart-choice
description: choosing a chart form from the shape of the data
stages: director, ai-edit
---

## Essentials
- "line" or "area": 3 or more points in time order. "bar": 2 to 5 amounts. "hbar": long labels. "donut" or "pie": parts of one whole, at most 4. "bar3d": the climax comparison. "number": one figure alone.
- "value" is the plain number in one unit; "display" is how it prints; "unit" is a short suffix (%, B, Cr).
- Never invent or interpolate points. Too few points means no chart.

## Choose by the question being answered
| The sentence says | Use |
|---|---|
| it grew or shrank over years | line (area if the size matters) |
| A against B | bar |
| ranking with long names | hbar |
| X percent of the whole | donut |
| one number | number, counter or hookStat |

## Data rules
- Same unit and same currency for every item. 900 million and 1.2 billion become 0.9 and 1.2 with unit B, printed with their own display.
- Same kind of measure: do not chart revenue next to valuation as if comparable.
- Keep time in order, left to right.
- A negative result is shown as a loss, not as a smaller positive bar.
- Every value must appear in the caption or cited facts.

## Readability on a phone
- At most 5 items. Labels of 1 or 2 words (a year is ideal).
- The kicker names what is measured: "REVENUE", "VALUATION".
- One highlight idea per chart: the fall, the jump or the gap.
- Give a chart at least 3 seconds.

## Honesty
Do not choose a form that exaggerates: no pie for change over time, no 3D where small differences matter.

## Example
Caption facts: revenue 1.8 billion and loss 1.9 billion in one year.
chart {chartType "bar", kicker "REVENUE vs LOSS", unit "B", items [{label "Revenue", value 1.8, display "$1.8B"}, {label "Loss", value 1.9, display "$1.9B"}]}
Two figures make a bar. The same two figures do not make a line.
