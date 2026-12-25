/* 屋里：单独一间小屋子，一整张画好，进门、出门切过去（外头是连着的一张大地图，见 outdoor.js）。
   地板和墙都是贴上去的整块瓦片；家具按脚底的 y 定前后。怎么走、怎么撞在 ground.js。 */
import { THREE, TILE, Z, zOf, QuadBatch, Layer } from '../engine/gfx.js';
import { Ground } from './ground.js';

export class Scene extends Ground {
  constructor(gfx, art, map) {
    super(art, map); this.gfx = gfx;
    this.group = new THREE.Group(); this.group.visible = false; gfx.scene.add(this.group);
    this.buildFloor();
    this.props = new Layer(this.group, 600, 'blend');
    this.buildProps(); this.buildCollision();
  }
  buildFloor() {
    const { map, art } = this;
    /* 整间画成一张的：直接贴那一张 */
    if (map.shell && art.has(map.shell)) {
      const f = art.frame(map.shell), b = (this.terrain = new QuadBatch(f.atlas.texture, 1, 'cut')); b.begin(); b.add(f, 0, 0, Z.decal, { noAnchor: true }); b.end(); this.group.add(b.mesh);
      const m = new QuadBatch(art.byName.terrain.texture, 8, 'cut'); m.begin(); for (const d of map.decals) if (d.over) m.add(art.frame(d.frame), d.tx * TILE, d.ty * TILE, Z.decal + 0.1, { noAnchor: true }); m.end(); this.group.add(m.mesh);   /* 门垫铺在上头 */
      return;
    }
    const b = (this.terrain = new QuadBatch(art.byName.terrain.texture, map.decals.length + 4, 'cut')); b.begin();
    for (const d of map.decals) b.add(art.frame(d.frame), d.tx * TILE, d.ty * TILE, Z.decal, { noAnchor: true });
    b.end(); this.group.add(b.mesh);
  }
  touchProps() { this.buildProps(this.frameOf); }
  buildProps(frameOf) {
    this.frameOf = frameOf || null;
    /* 从后到前，贴地的（地毯）最先 */
    const key = (p) => (p.deco || p.flat ? -1e6 : 0) + p.y;
    const list = this.map.props.concat(this.extra).filter((p) => !p.fx && !p.hidden).sort((a, b) => key(a) - key(b));
    this.props.begin();
    for (const p of list) this.props.add(this.frameFor(p), p.x, p.y, p.deco || p.flat ? Z.ground + (p.y / this.pxH) * 0.5 : zOf(p.y), p.tint ? { tint: p.tint } : undefined);
    this.props.end();
  }
  animateWater() {}
  setActive(on) { this.group.visible = on; if (on) this.gfx.setClear(0x2B2228); }
}
