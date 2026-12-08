import React from "react";
import catalog from "./catalog.json";
import { Burst, Cta, EndCard, Lesson, LowerThird, TitleCard, Welcome } from "./cards";
import { Chart } from "./chart";
import type { P } from "./common";
import { Coins3D, Globe3D, Particles3D, Tunnel3D } from "./three";
import { StatGrid, Steps, Ranking, Definition, Versus, BarChart, BigText, BigWord, Collapse, Compare, CounterRing, Donut, DotField, Flow, HookStat, Kinetic, LineChart, List, LossCard, MoneyStack, NameCard, Quote, Stamp, Statement, Timeline } from "./graphics";

/* every type in catalog.json needs a component here: a missing one would be a dead frame */
const COMPONENTS: Record<keyof typeof catalog, React.FC<P>> = {
  hookStat: HookStat, bigText: BigText, kinetic: Kinetic, flow: Flow, dotField: DotField, counter: CounterRing,
  moneyStack: MoneyStack, lineChart: LineChart, barChart: BarChart, donut: Donut, compare: Compare, lossCard: LossCard,
  collapse: Collapse, timeline: Timeline, list: List, bigWord: BigWord, nameCard: NameCard, stamp: Stamp, quote: Quote,
  statement: Statement, statGrid: StatGrid, steps: Steps, ranking: Ranking, definition: Definition, versus: Versus, burst: Burst, chart: Chart, globe3d: Globe3D, coins3d: Coins3D, tunnel3d: Tunnel3D, particles3d: Particles3D, lowerThird: LowerThird, welcome: Welcome, title: TitleCard, lesson: Lesson, cta: Cta, endCard: EndCard,
};

export const OVERLAYS: Record<string, { label: string; C: React.FC<P>; defaults: Record<string, any>; fields: Record<string, string> }> =
  Object.fromEntries(Object.entries(catalog).map(([k, v]) => [k, { label: v.label, C: COMPONENTS[k as keyof typeof catalog], defaults: v.defaults, fields: v.props as Record<string, string> }]));
