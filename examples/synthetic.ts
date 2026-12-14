import { buildGraph } from '../src/data/buildGraph';
import { folderHierarchyColorFn } from '../src/core/folderColors';
import { applySceneAppearance, createScene, MainThreadForceLayout, toLayoutParams } from '../src/core/scene';
import { fallbackColorFn } from '../src/render/palette';
import { seedPosition, seedRadius } from '../src/data/seed';
import { mergeSettings } from '../src/settings';

const paths = [
	'Research/Optics/Lens.md',
	'Research/Models/Camera.md',
	'Research/Models/Archive/Prism.md',
	'Engineering/Optics/Telescope.md',
];
const graph = buildGraph(
	paths.map((path) => ({ path, basename: path.split('/').pop()!.replace('.md', '') })),
	{
		[paths[0]!]: { [paths[1]!]: 1, [paths[3]!]: 1 },
		[paths[1]!]: { [paths[2]!]: 1 },
	},
	{},
	{ includeUnresolved: false, includeOrphans: true },
);
const settings = mergeSettings(null);
const root = document.querySelector<HTMLElement>('#scene')!;
const scene = createScene(root, graph);
const layout = new MainThreadForceLayout();
const seeds = new Float32Array(graph.nodes.flatMap((node) => seedPosition(node.id, seedRadius(graph.nodes.length))));
layout.init(graph, seeds, toLayoutParams(settings.physics));
scene.setColorFn(folderHierarchyColorFn(fallbackColorFn, {}));
scene.setData(graph, layout.positions);
scene.camera.position.set(0, 15, 65);
scene.camera.lookAt(0, 0, 0);
applySceneAppearance(scene, settings);
const resize = () => scene.resize(root.clientWidth, root.clientHeight);
window.addEventListener('resize', resize);
resize();
function frame() {
	if (layout.step()) scene.updatePositions();
	scene.render(1 / 60);
	root.dataset.rendered = String(scene.drawCalls);
	window.requestAnimationFrame(frame);
}
frame();
