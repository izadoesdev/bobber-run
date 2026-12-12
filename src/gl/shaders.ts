// GLSL for the renderer. World: x right, y down (south), z up. The camera looks from the south and
// above, so a point (x,y,z) lands on screen at (x, y - z) and is nearer the more (y + z) it has.
const HASH = `
float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); }
`;
const NOISE = `${HASH}float noise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), u.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), u.x), u.y); }
`;
const LIGHTS = `
uniform int uNL; uniform vec4 uL[16]; uniform vec3 uLC[16]; uniform float uLZ[16];   // uLZ: each lamp's height
// The same capped light list serves both solid faces and the water. A lamp leaves two
// coloured pools and a short, stepped vertical stack of reflected slivers below it.
vec3 pointLights(vec3 p, vec3 n, bool water, float drift){
  vec3 acc = vec3(0);
  for (int i = 0; i < 16; i++){
    if (i >= uNL) break;
    vec4 L = uL[i]; vec3 d = vec3(L.xy, uLZ[i]) - p;
    float r = length(d.xy)/L.z;
    if (r >= 1.0) continue;
    vec3 tint = uLC[i];
    if (water){
      float y = -d.y, x = abs(d.x + drift);
      float cut = step(0.0,y)*step(y,16.0)*step(mod(y,3.0),1.25)*step(x,4.0 - y*.18);
      vec3 outer = mix(tint, vec3(.98,.44,.40), step(tint.b,tint.r)*.72);
      acc += L.w*(outer*.085 + tint*(.16*step(r,.49) + cut*.65));
    } else {
      float k = 1.0 - r;
      acc += tint*L.w*k*k*(.55 + .45*max(dot(n,normalize(d)),0.0));
    }
  }
  return acc;
}
`;
// Style is independent of actual resolution: on a small screen both pixel modes can hit the same cap.
const STYLE = `
uniform float uPx; uniform bool uChunky;
float st(float x, float n){ return uPx > 0.0 ? floor(x*n + 0.5)/n : x; }
vec3 stL(vec3 c, float n){ if (uPx <= 0.0) return c; float l = max(max(c.r, c.g), c.b), q = floor(sqrt(l)*n + 0.3)/n; return l > 1e-4 ? c*(q*q/l) : c; }   // light pools: soft rings that never spread the faint tail
`;
// full-screen quad, at the far plane (the ground is drawn behind the meshes; post passes don't depth test)
export const QUAD_VS = `#version 300 es
layout(location=0) in vec2 aP; out vec2 vUV;
void main(){ vUV = aP*0.5 + 0.5; gl_Position = vec4(aP, 1.0, 1.0); }`;

export const GROUND_FS = `#version 300 es
precision highp float; precision highp int;
in vec2 vUV; out vec4 outC;
uniform sampler2D uH, uFoam, uShadow, uTh, uPal;
uniform vec4 uHR, uHT, uCam;
uniform float uT, uWT, uWind, uRain, uNight, uCloud, uDusk; uniform bool uCalm;
uniform vec2 uWD; uniform vec3 uSun, uSunC, uAmb, uSky;
${NOISE}${LIGHTS}${STYLE}
const float HS = 40.0;
float H(vec2 w){ return texture(uH, (w - uHT.xy)/uHT.zw).r; }
// the biome weights stored with the heights: reef minus mangrove (one signed channel: never both), kelp, volcanic
vec3 BIO(vec2 w){ return texture(uH, (w - uHT.xy)/uHT.zw).gba; }
vec2 TUV(vec2 w){ return (w - uHR.xy)/uHR.zw; }
// island themes (biome.ts): R = theme row in the palette table, G = how strongly it holds, B = the island's own shade.
// The table holds per theme: 0 wet, 1 sand, 2 sand2, 3 grass, 4 grass2, 5 forest, 6 rock, 7 cliff, 8 cliff2, 9 flowers,
// 10..12 shallow, mid and deep water, 13 (beach, patch, flowers, speckle), 14 (rockAt, snow, outcrops, glow),
// 15 (clarity, altBeach, bands, -)
vec4 TH(vec2 w){ return texture(uTh, (w - uHT.xy)/uHT.zw); }
vec4 PAL(int t, int k){ return texelFetch(uPal, ivec2(k, t), 0); }
float warm(float y){ return clamp((y - 1500.0)/1000.0, 0.0, 1.0); }
float cold(float y){ return clamp((-y - 1300.0)/1000.0, 0.0, 1.0); }
// One four-point star in a few large cells. Arm thickness follows the art grid.
float glint(vec2 p, float pw){
  vec2 tile = floor(p/28.0);
  float id = hash(tile);
  if (id < (uChunky ? .68 : .42)) return 0.0;
  vec2 pos = (tile + .16 + .68*vec2(hash(tile+7.0),hash(tile+17.0)))*28.0;
  vec2 d = abs(p - pos);
  float peak = uCalm ? .72 : smoothstep(.3,1.0,sin(uT*1.75+id*48.0));
  float radius = (.8 + peak*1.65)*min(1.0,1.5/pw);
  float line = min(d.x,d.y) - max(.24,pw*.47);
  float star = min(length(d)-.62,max(line,max(d.x,d.y)-radius));
  return peak*(1.0-smoothstep(-pw*.38,pw*.38,star));
}
// Only Smooth blends across depth boundaries, over roughly one device pixel.
float band(float d, float edge, float aa){
  if (uPx > 0.0) return step(edge,d);
  return smoothstep(edge-aa,edge+aa,d);
}
// Seabed shape the heightfield is too coarse for: deep basins and gullies in open water, and now and then
// a blue hole in the shallows. Returns the depth to colour by, from the true depth.
float seaDepth(vec2 p, float depth){
  float open = smoothstep(0.3, 0.5, depth);
  float vd = depth + ((noise(p*0.0016 + 8.0) - 0.4)*0.5 + (noise(p*0.006 + noise(p*0.02)*1.5) - 0.5)*0.25)*open;
  vec2 c = floor(p/240.0);
  if (hash(c + 5.3) > 0.6 && depth > 0.03 && depth < 0.45){                 // only holes that land in shallows show
    vec2 o = (c + 0.25 + 0.5*vec2(hash(c + 1.7), hash(c + 2.9)))*240.0;
    float d = length(p - o)/(9.0 + 12.0*hash(c + 4.1)) + (noise(p*0.15) - 0.5)*0.25;
    vd = mix(1.2, vd, smoothstep(0.75, 1.0, d));
  }
  return vd; }
float terrainShadow(vec2 p, float h0){
  vec2 sd = normalize(uSun.xy + 1e-4); float tanE = uSun.z/max(length(uSun.xy), 1e-3), s = 0.0;
  for (int i = 1; i <= 10; i++){ float d = float(i)*3.0; if (H(p + sd*d)*HS > h0*HS + d*tanE + 0.4) s += 0.11; }
  return min(s, 0.8); }
void main(){
  vec2 p = uCam.xy + vec2(vUV.x, 1.0 - vUV.y)*uCam.zw;
  float pw = max(fwidth(p).x, fwidth(p).y);                 // world units per screen pixel (taken here, in uniform control flow)
  float h = H(p), wm = warm(p.y), cd = cold(p.y);
  vec3 bm = BIO(p);                                           // biome weights: reef (or mangrove, below zero), kelp, volcanic
  float mg = max(-bm.x, 0.0); bm.x = max(bm.x, 0.0);
  vec4 th = TH(p); float tw = th.g; int ti = int(th.r*255.0 + 0.5);
  vec2 tu = TUV(p), tp = 1.0/vec2(textureSize(uShadow, 0));
  float objSh = (texture(uShadow, tu).r*2.0 + texture(uShadow, tu + vec2(tp.x*2.0, 0)).r + texture(uShadow, tu - vec2(tp.x*2.0, 0)).r
               + texture(uShadow, tu + vec2(0, tp.y*2.0)).r + texture(uShadow, tu - vec2(0, tp.y*2.0)).r)/6.0;
  float cloud = st(smoothstep(.54,.84,noise(p*.006 + uWD*uT*.005)),2.0)*uCloud;
  float sunVis = 1.0 - cloud*.3;
  vec3 shadow = vec3(66,54,120)/255.0;
  vec3 daylight = uAmb + uSunC;
  float shade = .40*st(objSh,5.0);
  vec3 col;
  if (h > 0.0){
    float dx = H(p + vec2(1, 0)) - H(p - vec2(1, 0)), dy = H(p + vec2(0, 1)) - H(p - vec2(0, 1));
    vec3 n = normalize(vec3(-dx*HS*0.5, -dy*HS*0.5, 1.0));
    float det = noise(p*.081), det2 = noise(p*.22), hh = h + (det - .5)*.024;
    vec3 wet   = mix(mix(vec3(.66,.58,.42), vec3(.80,.73,.55), wm), vec3(.52,.50,.46), cd);
    vec3 sand  = mix(mix(vec3(.88,.79,.57), vec3(.97,.92,.77), wm), vec3(.71,.68,.62), cd);
    vec3 grass = mix(mix(vec3(.45,.61,.29), vec3(.50,.71,.29), wm), vec3(.47,.52,.40), cd);
    vec3 forest= mix(mix(vec3(.24,.38,.21), vec3(.16,.40,.21), wm), vec3(.21,.28,.23), cd);
    vec3 rock = vec3(.52,.55,.58), snow = vec3(.93,.95,.97), peak;
    float tex2 = st(det2, 3.0);                                   // grass/forest speckle on the pixel grid
    vec2 q = floor(p) + 0.5;
    // biomes: white coral sand and lush green; grey shingle and moss on kelp coasts; black sand and basalt on the ember isles
    wet = mix(mix(mix(wet, vec3(.80,.76,.60), bm.x), vec3(.40,.41,.40), bm.y), vec3(.13,.12,.13), bm.z);
    sand = mix(sand, vec3(.98,.95,.84), bm.x);
    sand = mix(sand, mix(vec3(.52,.53,.51), vec3(.68,.68,.64), step(0.5, hash(q))), bm.y);
    sand = mix(sand, mix(vec3(.19,.18,.19), vec3(.30,.28,.28), step(0.6, hash(q + 2.0))), bm.z);
    // the ember isles: ash and scorched scrub, with a few hardy olive patches
    vec3 ash = mix(vec3(.34,.31,.27), vec3(.44,.43,.28), st(smoothstep(0.55, 0.7, noise(p*0.05 + 3.0)), 2.0));
    grass = mix(mix(mix(grass, vec3(.38,.70,.30), bm.x), vec3(.32,.46,.30), bm.y), ash, bm.z);
    forest = mix(mix(mix(forest, vec3(.12,.42,.22), bm.x), vec3(.13,.26,.19), bm.y), vec3(.22,.21,.17), bm.z);
    rock = mix(mix(rock, vec3(.42,.45,.47), bm.y), vec3(.24,.23,.25), bm.z);
    // mangroves: dark mud flats and a dense, low, dark green canopy
    wet = mix(wet, vec3(.25,.22,.15), mg);
    sand = mix(sand, mix(vec3(.33,.28,.19), vec3(.42,.36,.24), step(0.55, hash(q + 4.0))), mg);
    grass = mix(grass, vec3(.22,.40,.17), mg); forest = mix(forest, vec3(.08,.25,.11), mg);
    // shores and meadows change character along the coast: stony beaches, dry or mossy patches, flowers
    float region = noise(p*0.016 + 40.0);
    float pebbles = st(smoothstep(0.66, 0.76, region), 2.0);
    vec3 pebC = mix(vec3(.58,.54,.48), vec3(.76,.72,.64), step(0.45, hash(q))), pebWet = vec3(.42,.42,.40);
    vec3 patchC = mix(vec3(.66,.64,.36), vec3(.36,.52,.30), cd); float patchK = smoothstep(0.55, 0.75, noise(p*0.03 + 9.0))*0.6;
    vec3 flowerC = mix(mix(vec3(.96,.92,.80), vec3(.98,.82,.30), step(0.5, hash(q + 5.0))), vec3(.92,.52,.66), step(0.8, hash(q + 9.0)));
    vec3 cliffA = vec3(.50,.47,.43), cliffB = vec3(.62,.58,.52);
    float beach = 0.07 + 0.07*region, rockAt = mix(mix(0.72, 0.6, cd), 0.42, bm.z), flowerD = 0.015*(1.0 - bm.z)*(1.0 - mg);
    float snowK = cd, snowLo = 0.42, outcrop = 0.0, glow = 0.0, strata = 0.0, cliffDim = mix(1.0, 0.5, bm.z);
    if (tw > 0.004){                                              // the island's theme over the region's colours
      vec4 pA = PAL(ti, 13), pB = PAL(ti, 14), pC = PAL(ti, 15);
      vec3 jit = 1.0 + (vec3(hash(vec2(th.b*97.0, 1.0)), hash(vec2(th.b*97.0, 2.0)), hash(vec2(th.b*97.0, 3.0))) - 0.5)*0.1;   // this island's own shade
      vec3 s1 = PAL(ti, 1).rgb, s2 = PAL(ti, 2).rgb;
      wet = mix(wet, PAL(ti, 0).rgb, tw);
      sand = mix(sand, mix(s1, s2, step(1.0 - pA.w, hash(q + 2.0)))*jit, tw);
      grass = mix(grass, PAL(ti, 3).rgb*jit, tw); forest = mix(forest, PAL(ti, 5).rgb*jit, tw); rock = mix(rock, PAL(ti, 6).rgb, tw);
      cliffA = mix(cliffA, PAL(ti, 7).rgb, tw); cliffB = mix(cliffB, PAL(ti, 8).rgb, tw); cliffDim = mix(cliffDim, 1.0, tw);
      // a stretch of the coast beached in the other sand
      pebbles = mix(pebbles, st(smoothstep(0.86 - 0.5*pC.y, 0.9 - 0.5*pC.y, region), 2.0), tw);
      pebC = mix(pebC, mix(s2, s1*0.92, step(0.6, hash(q)))*jit, tw); pebWet = mix(pebWet, PAL(ti, 0).rgb*0.9, tw);
      patchC = mix(patchC, PAL(ti, 4).rgb*jit, tw);
      patchK = mix(patchK, st(smoothstep(0.66 - 0.32*pA.y, 0.74 - 0.32*pA.y, noise(p*0.03 + 9.0)), 2.0)*0.9, tw);
      flowerC = mix(flowerC, mix(PAL(ti, 9).rgb, flowerC, step(0.8, hash(q + 13.0))), tw);
      flowerD = mix(flowerD, pA.z*(0.3 + 1.4*noise(p*0.05 + 31.0)), tw);   // in drifts, not evenly
      beach += pA.x*tw; rockAt = mix(rockAt, pB.x, tw);
      snowK = max(cd, pB.y*tw); snowLo = 0.42 - 0.3*pB.y*tw; outcrop = pB.z*tw; glow = pB.w*tw; strata = clamp(pC.z*2.0 - 1.0, 0.0, 1.0)*tw;
    }
    // the far north: a frosted, pale blue-white band where the sea meets the shore
    wet = mix(wet, vec3(.80,.88,.93), smoothstep(0.35, 0.8, cd)*0.85);
    peak = mix(mix(mix(vec3(.68,.70,.72), vec3(.30,.28,.29), bm.z), cliffB*1.08, tw), snow, snowK);   // bare summits in the island's own stone
    sand = mix(sand, pebC, pebbles);
    wet = mix(wet, pebWet, pebbles);
    grass = mix(grass, patchC, patchK);
    // A strip of honey-coloured sand on temperate shores, between the surf and the grass.
    float beachLight = (1.0 - max(max(cd, mg), bm.z))*(1.0 - pebbles);
    col = mix(wet, sand, st(smoothstep(0.018, 0.04, hh), 2.0))*mix(vec3(1), vec3(1.13,0.95,0.74), beachLight);
    float meadow = st(smoothstep(beach, beach + 0.04, hh), 2.0);
    col = mix(col, grass*(0.9 + tex2*0.23)*vec3(.97,1.08,.97), meadow);
    // rocky outcrops breaking through the turf
    col = mix(col, rock*(0.82 + det*0.36), outcrop*meadow*st(smoothstep(0.9 - outcrop*0.22, 0.94 - outcrop*0.22, noise(p*0.045 + 21.0) + det2*0.06), 2.0));
    float flower = step(1.0 - flowerD, hash(q + 17.0))*step(beach + 0.05, hh)*step(hh, 0.34);   // meadow flowers
    col = mix(col, flowerC, flower);
    col = mix(col, forest*(0.8 + tex2*0.35), st(smoothstep(0.33, 0.40, hh), 2.0));
    vec3 rockC = mix(rock, mix(rock, cliffB, step(0.5, fract(hh*14.0 + det*0.5))), strata);   // strata on banded rock (mesa, chalk)
    col = mix(col, rockC*(0.85 + det*0.3), st(smoothstep(rockAt, rockAt + 0.06, hh), 2.0));
    col = mix(col, peak, st(smoothstep(mix(0.88, 0.74, snowK), mix(0.92, 0.78, snowK), hh), 2.0));
    col = mix(col, snow, st(snowK*smoothstep(snowLo, snowLo + 0.16, hh)*smoothstep(0.75, 0.95, n.z)*0.85, 2.0));
    float cliff = st(smoothstep(0.8, 0.66, n.z)*smoothstep(0.05, 0.1, hh), 2.0);    // steep faces show bare, banded rock
    col = mix(col, mix(cliffA, cliffB, st(fract(hh*28.0 + det*0.6), 2.0))*(0.9 + 0.2*hash(q))*cliffDim, cliff);
    float avg = (H(p + vec2(5, 0)) + H(p - vec2(5, 0)) + H(p + vec2(0, 5)) + H(p - vec2(0, 5)))*0.25;
    float ao = 0.62 + 0.38*st(clamp(1.0 - (avg - h)*6.0, 0.62, 1.0)*2.63 - 1.63, 3.0);
    float diff = st(max(dot(n, uSun), 0.0), 4.0), tsh = st(terrainShadow(p, h)/0.8, 3.0)*0.8;   // stepped like the voxel faces
    vec3 light = uAmb*ao*(0.8 + 0.2*n.z) + uSunC*diff*sunVis*(1.0 - tsh);
    light += stL(pointLights(vec3(p, 0.0), n, false, 0.0), 3.0)*.55;
    col = mix(col*light,shadow*daylight,shade);
    col += vec3(.06,.04,.09)*tsh*(1.0 - uNight);   // skylight along the foot of a cliff
    col += flowerC*flower*glow*(0.25 + 1.1*uNight);              // glowing caps on the fungal isles
    // a volcano's crater: a dip at the top of a tall ember-isle peak, its floor glowing lava that pulses slowly
    float lava = 0.0;
    if (bm.z > 0.4 && h > 0.95){                                  // only a wide, deep dip near the top: the crater
      float wide = (H(p + vec2(10, 0)) + H(p - vec2(10, 0)) + H(p + vec2(0, 10)) + H(p - vec2(0, 10)))*0.25;
      lava = st(smoothstep(0.4, 0.7, bm.z)*smoothstep(0.05, 0.12, wide - h), 2.0);
    }
    col = mix(col, mix(vec3(1.0, .42, .12), vec3(1.0, .72, .25), step(0.6, hash(floor(p*0.5 + uT*0.6))))*(0.85 + 0.15*sin(uT*1.7)), lava);
    float wetk = smoothstep(0.035, 0.0, h);                     // wet sand glistens
    col += uSunC*wetk*st(pow(max(dot(reflect(-uSun, n), normalize(vec3(0, .55, .85))), 0.0), 30.0), 2.0)*0.3*sunVis;
  } else {
    float depth = -h;
    // Bend the terraces, not the shore. The depth and all collisions stay in the heightfield.
    vec2 q = uChunky ? floor(p/2.0)*2.0 : p;
    float bend = noise(q*vec2(.029,.058)) + .28*noise(q*.135) - .64;
    float vd = seaDepth(q,depth) + bend*.065*smoothstep(.0,.15,depth);
    float aa = clamp(pw*.009,.001,.018);
    vec3 wc = mix(vec3(160,245,211),vec3(99,234,203),band(vd,.035,aa));
    wc = mix(wc,vec3(35,207,233),band(vd,.09,aa));
    wc = mix(wc,vec3(36,170,242),band(vd,.18,aa));
    wc = mix(wc,vec3(33,133,236),band(vd,.32,aa));
    wc = mix(wc,vec3(36,109,225),band(vd,.50,aa));
    wc = mix(wc,vec3(49,93,214),band(vd,.78,aa))/255.0;
    float ice = smoothstep(.3,.8,cd), clarity = 1.0;
    vec3 tint = vec3(-.02,.085,-.04)*wm + vec3(.14,.04,.03)*ice
      + vec3(-.04,.15,-.06)*bm.x + vec3(-.01,-.02,-.28)*bm.y
      + vec3(.07,-.15,-.17)*bm.z + vec3(.14,0,-.40)*mg;
    if (tw > .004){
      // Island palettes describe the deviation from temperate water at three depths.
      int k = vd < .18 ? 10 : vd < .50 ? 11 : 12;
      tint = mix(tint,PAL(ti,k).rgb,tw*tw);
      clarity = mix(1.0,PAL(ti,15).x*2.0,tw);
    }
    wc += tint*(1.0-.45*step(.50,vd));
    // Two waves carry broad swathes of reflected sky, crossed by much shorter horizontal cuts.
    vec2 drift = uWD*uWT*(.9 + uWind);
    float roll = sin(dot(p-drift,vec2(.094,.19))+uWT*.72);
    float crossWave = sin(dot(p,vec2(-.065,.21))-uWT*.95);
    vec2 swell = vec2(roll,crossWave);
    float sky = noise((q - drift)*vec2(.018,.043) + swell*.16);
    float stroke = noise(q*vec2(.095,.52) + vec2(sky*2.0,uWT*.32));
    float skyPatch = band(sky + stroke*.18,.83,.06);
    float cuts = band(stroke + sky*.17,1.0-uWind*.07,.05);
    float clear = clarity*(1.0-max(mg,max(bm.y,bm.z)))*(1.0-uNight)*(1.0-uRain);
    if (!uChunky && clear > .48 && vd < .18){
      vec2 cell = p*.44 + swell*.63;
      float loop = abs(sin(cell.y)+sin(cell.x));
      wc += vec3(.15,.08,.08)*clear*(1.0-smoothstep(.04,.29,loop))*step(.54,sky);
    }
    vec2 fo = texture(uFoam,tu).rg;
    float sunset = uDusk*(1.0-uRain);
    vec3 gleam = mix(mix(vec3(1,1,.94),vec3(1,.84,.67),sunset),vec3(.76,.85,1),uNight);
    gleam = mix(gleam,vec3(.87,.90,1),uRain);
    // The sky is visible only in the water. Colour the depths separately from the warm key.
    col = mix(wc, wc*vec3(.8,.56,.95) + vec3(.18,.02,.03),sunset);
    col = mix(col,col*vec3(.46,.42,.66) + vec3(.055,.012,.06),uNight);
    col = mix(col,vec3(.18,.17,.32) + wc*vec3(.38,.44,.43),uRain*(1.0-.55*uNight));
    col = mix(col,uSky,skyPatch*.145);
    float lane = 1.0-smoothstep(.04,.42,abs(vUV.x-.5-uSun.x*.33 + (sky-.5)*.20));
    float shine = cuts*(.32+.57*lane*max(sunset,uNight)) + fo.g*.18;
    shine += sunset*lane*(.12+.62*skyPatch)*band(stroke,.50,.09);
    col = mix(col,gleam,min(1.0,shine)*sunVis);
    if (vd > .11 && !uCalm && uRain < .6) col = mix(col,gleam,glint(p,pw)*sunVis);
    col = mix(col,shadow*daylight,shade);
    vec3 pool = pointLights(vec3(p,0),vec3(0,0,1),true,roll*1.7);
    col += pool;
    // Convert depth to distance in world units near the actual edge, including steep coasts.
    float foam = smoothstep(.075,.73,fo.r);
    if (depth < .20){
      vec2 slope = vec2(H(p+vec2(1,0))-H(p-vec2(1,0)),H(p+vec2(0,1))-H(p-vec2(0,1)))*.5;
      float dist = depth/max(.004,length(slope));
      float edge = 1.0-band(dist,(uChunky ? 1.45 : .93)+.24*roll,pw*.5);
      float arc = abs(dist-4.2-roll*.67-crossWave*.42);
      float broken = (1.0-band(arc,uChunky ? .75 : .39,pw*.5))*band(stroke*.30+sky,.57,.1);
      foam = max(foam,max(edge,broken*.91));
      if (ice > .0){
        float shelf = depth + (noise(p*.07)-.5)*.05;
        vec3 ic = mix(vec3(.84,.93,1),vec3(1),step(.55,sky));
        ic = mix(ic,vec3(.65,.77,.98),band(shelf,.031,aa));
        col = mix(col,ic*daylight,ice*(1.0-band(shelf,.044,aa))*step(.38,noise(p*.011+5.0)));
      }
    }
    if (uRain > .01){
      vec2 g = floor(p/13.0);
      float cycle = uT*1.35+hash(g), ph = fract(cycle);
      vec2 id = g + floor(cycle)*5.17;
      vec2 ctr = g*13.0 + 3.5 + vec2(hash(id+3.0),hash(id+7.0))*6.0;
      float d = length((p-ctr)*vec2(1,1.75));
      float ring = (1.0-smoothstep(.27,.77,abs(d-ph*3.1)))*(1.0-ph);
      foam = max(foam,step(hash(id+5.0),.33*uRain)*ring*.64);
    }
    vec3 foamC = vec3(244,255,252)/255.0*mix(daylight,gleam,.38);
    col = mix(col,foamC + pool*.4,st(foam,3.0));
  }
  col *= 1.0-cloud*.06;
  outC = vec4(col, 0.0);                                         // alpha 0: ground (meshes write 1, for outlines)
}`;

export const MESH_VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec4 aCol;
layout(location=3) in vec4 aI0; layout(location=4) in vec4 aI1; layout(location=5) in vec4 aIT;
uniform vec4 uCam, uHR; uniform vec2 uShXY; uniform int uMode;
out vec3 vW; out vec3 vN; out vec4 vC; out float vG; out float vK;
void main(){
  vG = aI1.w; vK = aIT.a;
  vec3 q = aPos*aI0.w, nn = aNor;
  float cp = cos(aI1.y), sp = sin(aI1.y), cr = cos(aI1.z), sr = sin(aI1.z);
  q = vec3(q.x, q.y*cr - q.z*sr, q.y*sr + q.z*cr); nn = vec3(nn.x, nn.y*cr - nn.z*sr, nn.y*sr + nn.z*cr);   // roll
  q = vec3(q.x*cp - q.z*sp, q.y, q.x*sp + q.z*cp); nn = vec3(nn.x*cp - nn.z*sp, nn.y, nn.x*sp + nn.z*cp);   // pitch
  float c = cos(aI0.z), s = sin(aI0.z);
  vec3 w = vec3(aI0.x + q.x*c - q.y*s, aI0.y + q.x*s + q.y*c, q.z + aI1.x);
  vN = vec3(nn.x*c - nn.y*s, nn.x*s + nn.y*c, nn.z); vW = w; vC = vec4(aCol.rgb*aIT.rgb, aCol.a);
  if (uMode == 1){ vec2 g = w.xy - uShXY*max(w.z, 0.0); gl_Position = vec4(((g - uHR.xy)/uHR.zw)*2.0 - 1.0, 0.0, 1.0); }
  else gl_Position = vec4((w.x - uCam.x)/uCam.z*2.0 - 1.0, 1.0 - (w.y - w.z - uCam.y)/uCam.w*2.0, 1.0 - ((w.y - uCam.y) + w.z + 90.0)/(uCam.w + 280.0)*2.0, 1.0);
}`;
export const MESH_FS = `#version 300 es
precision highp float; precision highp int;
in vec3 vW; in vec3 vN; in vec4 vC; in float vG; in float vK; out vec4 o;
uniform int uMode; uniform vec3 uSun, uSunC, uAmb, uWater; uniform float uNight;
uniform sampler2D uH; uniform vec4 uHT;
${LIGHTS}${STYLE}
// vC.a marks glowable voxels (lamps, photophores, jellies); vG is the instance's glow (1 for lamps, 0..1 for sea life);
// vK is how fast the instance fades into the water below the waterline (1 for hulls, less for big pale sea life)
void main(){
  if (uMode == 1){ o = vec4(mix(1.0,.55,smoothstep(.3,2.5,vW.z))); return; }
  vec3 n = normalize(vN);
  float key = max(dot(n,uSun),0.0)/max(.35,uSun.z);
  float face = st(min(key,1.0),uChunky ? 2.0 : 3.0);
  vec3 light = uAmb + uSunC*face + stL(pointLights(vW,n,false,0.0),3.0)*.60;
  vec3 col = vC.rgb*light;
  float glow = clamp(vC.a*vG,0.0,1.0), sub = 0.0;
  col = mix(col,vC.rgb*(1.06 + uNight*.45),glow);
  if (vW.z < 0.9){                                  // below the waterline: fade into the water colour, darker with depth
    float h = texture(uH, (vW.xy - uHT.xy)/uHT.zw).r;
    if (h < 0.0){
      sub = st(clamp((0.9 - vW.z)*0.32*abs(vK), 0.0, 0.88), 4.0);
      vec3 wcol = uWater*mix(vec3(1.0), vec3(.60,.65,.93), st(smoothstep(0.12, 0.55, -h), 3.0));   // the ground's mid/deep bands
      col = mix(col, wcol*(uAmb + uSunC*0.7)*(1.0 - 0.3*clamp((-2.0 - vW.z)/6.0, 0.0, 1.0)), sub);
      col += vC.rgb*glow*(0.62 + uNight*.60)*exp(vW.z*0.12)*sub;       // glowing things shine up through the water
    }
  }
  o = vec4(col, (vK < 0.0 ? 1.0 : .45)*(1.0-sub));                          // alpha: how solid this pixel is, for the pixel outline
}`;

// A lighthouse beam: a wedge of light in the air at the lantern's height, one instance per beam, drawn after the
// meshes with the depth test on (no depth write), so it passes over the trees below the lamp and behind the tower
// itself. Its depth is the meshes' formula at that height.
export const BEAM_VS = `#version 300 es
uniform vec4 uCam; uniform vec4 uB[6]; uniform float uBZ[6];
out vec2 vP; flat out int vI;
void main(){
  int i = gl_InstanceID; vec4 B = uB[i]; float z = uBZ[i]; vec2 p = B.xy;
  if (gl_VertexID > 0){ float a = B.z + (gl_VertexID == 1 ? -0.26 : 0.26); p += vec2(cos(a), sin(a))*B.w*1.04; }
  vP = p; vI = i;
  gl_Position = vec4((p.x - uCam.x)/uCam.z*2.0 - 1.0, 1.0 - (p.y - z - uCam.y)/uCam.w*2.0, 1.0 - ((p.y - uCam.y) + z + 90.0)/(uCam.w + 280.0)*2.0, 1.0);
}`;
export const BEAM_FS = `#version 300 es
precision highp float; precision highp int;
in vec2 vP; flat in int vI; out vec4 o;
uniform vec4 uB[6]; uniform float uNight, uBK;
${STYLE}
void main(){
  vec4 B = uB[vI]; vec2 dv = vP - B.xy; float d = length(dv);
  float a = atan(dv.y, dv.x) - B.z; a = mod(a + 3.14159, 6.28318) - 3.14159;
  float b = smoothstep(0.22, 0.0, abs(a))*smoothstep(B.w, B.w*0.15, d)*smoothstep(3.0, 14.0, d);
  o = vec4(vec3(1.0, .84, .58)*st(b, 3.0)*(0.06 + uNight*0.5)*uBK, 0.0);
}`;

// soft discs/rings stamped into a world-aligned buffer: R = foam, G = ripple height
export const FOAM_VS = `#version 300 es
layout(location=0) in vec4 aP;   // x, y, size (long axis), alpha
layout(location=1) in vec4 aQ;   // kind (0 disc, 1 ring), heading, aspect (short/long), foam share
uniform vec4 uHR; uniform float uPx;
out float vA; flat out vec4 vQ;
void main(){ vA = aP.w; vQ = aQ; gl_Position = vec4(((aP.xy - uHR.xy)/uHR.zw)*2.0 - 1.0, 0.0, 1.0); gl_PointSize = aP.z*uPx; }`;
export const FOAM_FS = `#version 300 es
precision mediump float; precision highp int;
in float vA; flat in vec4 vQ; out vec4 o;
void main(){
  vec2 q = (gl_PointCoord*2.0 - 1.0)*vec2(1.0, -1.0);          // point sprites run top-down; the buffer is world-up
  float c = cos(vQ.y), s = sin(vQ.y); q = vec2(q.x*c + q.y*s, -q.x*s + q.y*c);
  float d = length(q/vec2(1.0, max(vQ.z, 0.05))); if (d > 1.0) discard;
  float a = vQ.x > .5 ? 1.0-smoothstep(0.0,.16,abs(d-.84)) : 1.0-smoothstep(.1,1.0,d);
  if (vQ.x > 2.5){                         // school: alternating long arcs with a thin echo
    float gap = abs(q.x*q.y);
    if (gap < .052 || (q.x > .46 && q.x < .60 && q.y > .0)) discard;
    a = 1.0-smoothstep(.018,.075,abs(d-.84));
    if (q.x*q.y > .12) a += .70*(1.0-smoothstep(.0,.043,abs(d-.95)));
  } else if (vQ.x > 1.5 && q.x > 0.0) discard;   // blade: just the trailing half
  o = vec4(a*vA*vQ.w, a*vA*(vQ.x > 0.5 ? 0.9 : 0.4), 0.0, 1.0); }`;

// coloured particles drawn in the scene (sparks, debris, spray)
export const PART_VS = `#version 300 es
layout(location=0) in vec4 aP; layout(location=1) in vec4 aC; layout(location=2) in float aS;   // x, y, z, size ; rgba ; style
uniform vec4 uCam; uniform float uPpu; out vec4 vC; flat out float vS;
// points smaller than ~2.5 pixels pop on and off as they cross pixel centres; keep them at least that big and
// dim them to keep the same total light
// depth as the meshes have it, a unit above the particle, so a hull or tree in front of it covers it
void main(){ vC = aC; vS = aS; float z = aP.z + 1.0;
  gl_Position = vec4((aP.x - uCam.x)/uCam.z*2.0 - 1.0, 1.0 - (aP.y - aP.z - uCam.y)/uCam.w*2.0, 1.0 - ((aP.y - uCam.y) + z + 90.0)/(uCam.w + 280.0)*2.0, 1.0);
  float s = aP.w*uPpu, sz = max(s, 2.5); vC.a *= min(1.0, (s*s)/(sz*sz)*1.6); gl_PointSize = sz; }`;
export const PART_FS = `#version 300 es
precision highp float; precision highp int;
in vec4 vC; flat in float vS; out vec4 o;
uniform vec3 uSun, uSunC, uAmb;
${STYLE}
void main(){
  vec2 q = gl_PointCoord*2.0 - 1.0; float d = length(q); if (d > 1.0) discard;
  if (vS > 0.5 && vS < 1.5){                                    // smoke puff: a little lit ball, stepped like the voxels
    vec3 n = normalize(vec3(q.x, q.y, sqrt(max(0.0, 1.0 - d*d)) + 0.3));
    float lit = st(max(dot(n, normalize(uSun)), 0.0), 3.0);
    vec3 c = vC.rgb*(uAmb*1.1 + uSunC*lit*0.85);
    float a = vC.a*(uPx > 0.0 ? 1.0 : smoothstep(1.0, 0.75, d));
    o = vec4(c, st(a, 3.0)); return; }
  float a = vC.a*smoothstep(1.0, 0.4, d);
  if (vS > 1.5) a = vC.a*(uPx > 0.0 ? st(smoothstep(1.0, 0.0, d), 2.0) : smoothstep(1.0, 0.0, d));   // glow: bright pixel core
  o = vec4(vC.rgb, a); }`;

// ---- post ----
// A frame uses the bottom-left uUVS share of its buffers (the view can be smaller than the buffers), so post passes
// read at vUV*uUVS; the blur stays inside that share.
// The bright parts of the scene, straight to quarter size: the threshold is taken at the four half-size points a
// quarter pixel covers (each a bilinear average of the scene), then averaged.
export const BRIGHT_FS = `#version 300 es
precision highp float; precision highp int; in vec2 vUV; out vec4 o; uniform sampler2D uT; uniform float uTh; uniform vec2 uUVS;
vec3 bright(vec2 uv){ vec3 c = texture(uT, uv*uUVS).rgb; float l = max(max(c.r, c.g), c.b); return c*smoothstep(uTh, uTh + 0.5, l); }
void main(){ vec2 d = 0.25*vec2(dFdx(vUV.x), dFdy(vUV.y));
  o = vec4((bright(vUV - d) + bright(vUV + d) + bright(vUV + vec2(d.x, -d.y)) + bright(vUV + vec2(-d.x, d.y)))*0.25, 1.0); }`;
export const BLUR_FS = `#version 300 es
precision highp float; precision highp int; in vec2 vUV; out vec4 o; uniform sampler2D uT; uniform vec2 uDir, uUVS;
vec3 tap(vec2 uv, vec2 lim){ return texture(uT, min(uv, lim)).rgb; }
void main(){ vec2 uv = vUV*uUVS, lim = uUVS - 0.5/vec2(textureSize(uT, 0)); vec3 c = tap(uv, lim)*0.227;
  c += (tap(uv + uDir*1.385, lim) + tap(uv - uDir*1.385, lim))*0.316;
  c += (tap(uv + uDir*3.231, lim) + tap(uv - uDir*3.231, lim))*0.070;
  o = vec4(c, 1.0); }`;
export const COMPOSITE_FS = `#version 300 es
precision highp float; precision highp int; in vec2 vUV; out vec4 o;
uniform sampler2D uScene, uBloom, uBlur;
uniform float uT, uTilt, uRain, uFlash, uBloomK, uSlant, uInk;
uniform vec2 uUVS; uniform vec4 uCam, uFogC;
${STYLE}${NOISE}
float rainDrops(vec2 p){
  vec2 dir = normalize(vec2(uSlant*.46,1));
  vec2 q = p-dir*164.0*uT;
  vec2 c = floor(q/15.0);
  float cycle = uT*2.6 + hash(c);
  vec2 id = c + floor(cycle)*vec2(7.13,3.71);
  if (hash(id+1.7) > uRain*.64) return 0.0;
  vec2 d = q-c*15.0-vec2(3,9)-vec2(hash(id+3.1),hash(id+7.7))*5.0;
  float t = -dot(d,dir), side = abs(d.x*dir.y-d.y*dir.x);
  if (t < 0.0 || t > 8.0 || side > .5) return 0.0;
  return .52*(1.0-t*.1)*sin(fract(cycle)*3.14159);
}
void main(){
  vec2 uv = vUV, tuv = vUV*uUVS;                                        // uv: position on screen; tuv: in the buffers
  vec4 s0 = texture(uScene, tuv); vec3 c = s0.rgb;
  float tb = smoothstep(0.38, 0.5, abs(uv.y - 0.5))*uTilt;               // miniature tilt-shift
  if (tb > 0.0) c = mix(c, textureLod(uBlur, tuv, 0.0).rgb, tb);
  if (uInk > 0.0){                                                      // a one-pixel ink edge where solid voxels meet the ground or water
    vec2 tx = 1.0/vec2(textureSize(uScene, 0));
    float nb = max(max(texture(uScene, tuv + vec2(tx.x, 0)).a, texture(uScene, tuv - vec2(tx.x, 0)).a), max(texture(uScene, tuv + vec2(0, tx.y)).a, texture(uScene, tuv - vec2(0, tx.y)).a));
    float edge = smoothstep(.48,.92,nb)*(1.0-smoothstep(.18,.65,s0.a));
    c = mix(c,vec3(.16,.137,.27),edge*uInk);
  }
  if (uBloomK > 0.0) c += texture(uBloom, tuv).rgb*uBloomK;
  if (uFogC.a > 0.01){                                                  // fog banks drifting over fjords and bogs, never over the boat
    vec2 wp = uCam.xy + vec2(uv.x, 1.0 - uv.y)*uCam.zw;
    float f = noise(wp*vec2(.006,.013) + vec2(uT*.011,uT*.004)) + (noise(wp*.028-uT*.035)-.5)*.34;   // banks with wispy edges
    float bank = st(smoothstep(0.20, 0.82, f), uChunky ? 2.0 : 4.0);
    float open = smoothstep(0.08, 0.4, length((uv - 0.5)*vec2(1.6, 1.0)));
    c = mix(c, uFogC.rgb, uFogC.a*bank*open*.58*(1.0 - s0.a*.62));
  }
  if (uRain > .01){
    vec2 wp = uCam.xy + vec2(uv.x,1.0-uv.y)*uCam.zw;
    c = mix(c,vec3(.87,.90,1),rainDrops(wp)*(1.0-s0.a*.65));
  }
  c += vec3(.89,.9,1.0)*uFlash*.38;
  o = vec4(c, 1.0);
}`;
export const COPY_FS = `#version 300 es
precision highp float; precision highp int; in vec2 vUV; out vec4 o; uniform sampler2D uT; uniform vec2 uUVS;
void main(){ o = texture(uT, vUV*uUVS); }`;
// The pixel-style frame scaled up to the canvas. uMap: device position (y up) of the frame's corner, and device pixels
// per frame pixel. Each device pixel samples its frame pixel's centre, except within half a device pixel of a pixel
// edge, where the linear filter blends the two: hard pixels at whole-number scales, even ones in between.
export const PRESENT_FS = `#version 300 es
precision highp float; precision highp int; out vec4 o; uniform sampler2D uT; uniform vec4 uMap;
void main(){
  vec2 t = (gl_FragCoord.xy - uMap.xy)/uMap.z, fl = floor(t), d = t - fl - 0.5, r = vec2(0.5 - 0.5/uMap.z);
  o = texture(uT, (fl + 0.5 + (d - clamp(d, -r, r))*uMap.z)/vec2(textureSize(uT, 0))); }`;
