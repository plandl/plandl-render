// Smoke from the chimney of a lit fireplace.
import { InstancedMesh, PlaneGeometry, ShaderMaterial, Sphere, Vector3 } from "three";

export interface Plume {
  mesh: InstancedMesh;
  /** The time in seconds, and how dark it is, 0 to 1. */
  update(time: number, dusk: number): void;
}

// Soft camera-facing wisps. Each keeps its birth phase as it rises, so the
// same eddy and gust travel up the plume instead of boiling in place.
export function plume(pot: Vector3, seed: number): Plume {
  const count = 42;
  const uniforms = { time: { value: seed * 4.7 }, dusk: { value: 0 } };
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms,
    vertexShader: `
      uniform float time;
      varying vec2 p;
      varying float age;
      varying float phase;
      void main(){
        float slot = float(gl_InstanceID) / ${count}.;
        age = fract(slot + time / 5.4);
        phase = time - age * 5.4;
        float eddy = 6.2 * phase + 4. * age;
        vec3 offset = vec3(
          2.75 * age * age + age * (.33 * sin(eddy) + .49 * sin(phase * 1.8)),
          age * (.61 + .45 * cos(phase * 3.1) + .22 * sin(eddy)),
          4.55 * age + .23 * age * sin(eddy));
        vec4 eye = modelViewMatrix * vec4(offset,1.);
        float radius = .128 + age * (1.09 + .22 * sin(eddy));
        p = uv * 2. - 1.;
        eye.xy += p * radius;
        gl_Position = projectionMatrix * eye;
      }`,
    fragmentShader: `
      uniform float dusk;
      varying vec2 p;
      varying float age;
      varying float phase;
      void main(){
        vec2 q = p + .12 * sin(5. * p.yx + phase * 6.);
        float density = pow(max(0., 1. - dot(q,q)), 2.);
        float alpha = .36 * density * (1. - smoothstep(.03,.96,age))
          * (1. - .65 * age) * smoothstep(0.,.05,age);
        vec3 smoke = mix(vec3(.54,.51,.48),vec3(1.25,1.29,1.33),smoothstep(.0,.56, age));
        gl_FragColor = vec4(smoke * (1. - .77 * dusk), alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const mesh = new InstancedMesh(new PlaneGeometry(), material, count);
  mesh.position.copy(pot);
  mesh.boundingSphere = new Sphere(new Vector3(1, 0, 2), 5);
  mesh.renderOrder = 2;
  return {
    mesh,
    update(time, dusk) {
      uniforms.time.value = time + seed * 4.7;
      uniforms.dusk.value = dusk;
    }
  };
}
