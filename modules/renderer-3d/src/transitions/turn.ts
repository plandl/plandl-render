import { Group } from "three";
import type { Object3D, Scene } from "three";

// The house turning on its ground as Rotate and Mirror turn its plan, before the turned plan's model takes its place.

export type Turn = "rotate" | "mirror";

/** How long each takes, ms. */
export const TURN_TIME: Readonly<Record<Turn, number>> = { rotate: 670, mirror: 550 };

export class TurningHouse {
  private readonly group = new Group();
  private readonly nodes: Object3D[];

  /** Turns all of the scene but what is `fixed`, about (x, y) metres. */
  constructor(
    private readonly scene: Scene,
    fixed: ReadonlySet<Object3D>,
    x: number,
    y: number
  ) {
    this.nodes = scene.children.filter((node) => !fixed.has(node));
    const contents = new Group();
    this.group.position.set(x, y, 0);
    contents.position.set(-x, -y, 0);
    this.group.add(contents);
    contents.add(...this.nodes);
    scene.add(this.group);
  }

  /** At `t` of the way, eased: a quarter turn clockwise, or turned over left to right. */
  pose(turn: Turn, t: number): void {
    const size = 1 - (turn === "rotate" ? 0.18 : 0.05) * Math.sin(Math.PI * t);
    this.group.rotation.z = turn === "rotate" ? (-Math.PI / 2) * t : 0;
    this.group.scale.set(turn === "rotate" ? size : size * Math.cos(Math.PI * t), size, 1);
  }

  restore(): void {
    this.scene.add(...this.nodes);
    this.group.removeFromParent();
  }
}
