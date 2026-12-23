// How you hang over the Earth: how wide it lies under you, how far down its edge is, the place below
// you, and the way its sunlight comes.
import { Matrix3, Matrix4, Vector3 } from "three";
import { wayTo, type Spot } from "./where";

export type Pose = {
  /** Half the angle the Earth fills: the wider, the lower you hang. */
  wide: number;
  /** How far under the middle of the picture its edge is, as an angle. */
  dip: number;
  below: Spot;
};

/** The place below you is this far from your feet toward the edge: where you look, not where you stand. */
const TOWARD_EDGE = 0.6;

/** The pose as the picture needs it (sky/backdrop.ts): where you are from the Earth's middle in its
 *  own radii, how the Earth is turned, and the way to the sun. */
export type Standing = { from: Vector3; turned: Matrix3; sun: Vector3 };

/** An upright frame at a place: east, north and up. */
function frameAt(up: Vector3, north: Vector3): Matrix4 {
  return new Matrix4().makeBasis(new Vector3().crossVectors(north, up), north, up);
}

export function standingOf({ wide, dip, below }: Pose, sunOver: Spot): Standing {
  const tilt = wide + dip;
  const seen = tilt + (Math.PI / 2 - wide) * TOWARD_EDGE;
  const up = wayTo(below);
  const north = wayTo({ longitude: below.longitude, latitude: below.latitude + 90 });
  const here = frameAt(new Vector3(0, Math.sin(seen), Math.cos(seen)), new Vector3(0, Math.cos(seen), -Math.sin(seen)));
  const turn = here.multiply(frameAt(up, north).transpose());
  return {
    from: new Vector3(0, Math.sin(tilt), Math.cos(tilt)).divideScalar(Math.sin(wide)),
    turned: new Matrix3().setFromMatrix4(turn),
    sun: wayTo(sunOver).applyMatrix4(turn),
  };
}
