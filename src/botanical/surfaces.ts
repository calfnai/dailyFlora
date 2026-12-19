import * as THREE from 'three';

const tau = 2 * Math.PI;
const yAxis = new THREE.Vector3(0, 1, 0);
const xAxis = new THREE.Vector3(1, 0, 0);

// A local frame follows the final stem tangent. Roll is around the face normal
// (+Z), so turning a flower cannot move the receptacle off the end of its stem.
export function frame(origin: THREE.Vector3, direction: THREE.Vector3, roll = 0) {
  const z = direction.clone().normalize();
  const x = (Math.abs(z.y) > 0.96 ? xAxis : yAxis).clone().cross(z).normalize().applyAxisAngle(z, roll);
  const y = z.clone().cross(x);
  return new THREE.Matrix4().makeBasis(x, y, z).setPosition(origin);
}

// Batch the many small curved surfaces by layer instead of paying a separate
// WebGL draw call for every floret, stamen, petal and internode.
export class Surfaces {
  private positions: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];
  private point = new THREE.Vector3();
  private color = new THREE.Color();

  grid(rows: number, columns: number, matrix: THREE.Matrix4 | null,
    sample: (t: number, u: number, point: THREE.Vector3, color: THREE.Color) => void) {
    const stride = columns + 1;
    for (let i = 0; i <= rows; i++) {
      for (let j = 0; j <= columns; j++) {
        const n = this.positions.length / 3;
        sample(i / rows, j / columns, this.point, this.color);
        if (matrix) this.point.applyMatrix4(matrix);
        this.positions.push(this.point.x, this.point.y, this.point.z);
        this.colors.push(this.color.r, this.color.g, this.color.b);
        if (i && j) this.indices.push(n - stride - 1, n - 1, n, n - stride - 1, n, n - stride);
      }
    }
  }

  oval(matrix: THREE.Matrix4, x: number, y: number, z: number, width: number,
    height: number, depth: number, tint: THREE.Color, steps = 8) {
    this.grid(Math.ceil(steps * 0.66), steps, matrix, (t, u, p, color) => {
      const a = t * Math.PI;
      const r = Math.sin(a);
      p.set(x + width * r * Math.cos(tau * u), y + height * r * Math.sin(tau * u), z + depth * Math.cos(a));
      color.copy(tint).multiplyScalar(1 - t * 0.46);
    });
  }

  stem(points: THREE.Vector3[], radius: number, tint: THREE.Color, sides: number) {
    const normal = new THREE.Vector3();
    const right = new THREE.Vector3();
    const tangent = new THREE.Vector3();
    const last = points.length - 1;
    this.grid(last, sides, null, (t, u, p, color) => {
      const i = Math.round(t * last);
      if (!u) {
        tangent.copy(points[Math.min(i + 1, last)]).sub(points[Math.max(i - 1, 0)]).normalize();
        if (!i) normal.copy(Math.abs(tangent.x) > 0.95 ? yAxis : xAxis);
        right.crossVectors(tangent, normal).normalize();
        normal.crossVectors(right, tangent);
      }
      const r = radius * (1.12 - t * 0.51);
      p.copy(points[i]).addScaledVector(normal, Math.cos(tau * u) * r).addScaledVector(right, Math.sin(tau * u) * r);
      color.copy(tint).multiplyScalar(0.58 + 0.54 * t + Math.cos(u * tau * 2) * 0.075);
    });
  }

  mesh(name: string) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.79 });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    return mesh;
  }
}
