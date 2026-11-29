/**
 * Stands in for two big libraries Mermaid can load: ELK (its default layout in version 12;
 * `render/diagrams.ts` asks for dagre, its classic engine, instead) and cytoscape (architecture
 * diagrams, some mind map layouts). Aliased in `vite.config.ts`, it keeps ~2 MB out of the build
 * and of every phone's offline cache. A diagram that still needs one of them fails and is shown as
 * its code, like any diagram that cannot be drawn.
 */
export default function notBundled(): never {
	throw new Error('This diagram layout is not part of PocketClass');
}
