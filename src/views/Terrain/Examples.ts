import { parseHexColor } from '@/utils/Colors'

export interface Example {
    name: string
    grid_size: number
    elevation_shader: string
    color_shader: string
}

function hexColorToWGSL(hex: string) {
    const { red, green, blue } = parseHexColor(hex)

    const red_norm = (red / 255).toFixed(2)
    const green_norm = (green / 255).toFixed(2)
    const blue_norm = (blue / 255).toFixed(2)

    return `vec3f(${red_norm}, ${green_norm}, ${blue_norm})`
}

function createColorFunction(low_hex_color: string, high_hex_color: string) {
    return /* wgsl */ `fn color(pos: vec2f, 
         elevation: f32,
         gradient: vec2f) -> vec3f {

    const low = ${hexColorToWGSL(low_hex_color)};
    const high = ${hexColorToWGSL(high_hex_color)};

    return mix(low, high, elevation);
}`
}

export const examples: Example[] = [
    {
        name: '2D noise',
        grid_size: 8,
        elevation_shader: /* wgsl */ `/* 
 * See "Examples" tab for more 
 * examples. See "Color" tab for color 
 * calculation code. Click and drag your 
 * cursor over the display to rotate in 3D.
 */
fn elevation(pos: vec2f) -> f32 {
    // Change seed to re-randomize the pattern
    const seed = 0;

    // Try different noise functions
    return 
    simplex_value_2d(pos, seed);
    // value_2d(pos, seed);
    // perlin_2d(pos, seed);
    // simplex_2d(pos, seed);
    // worley_2d(pos, seed);
    // worley_manhattan_2d(pos, seed);
    // worley_chebyshev_2d(pos, seed);
    // voronoi_edge_2d(pos, seed);
}`,
        color_shader: createColorFunction('#ff2d6c', '#ffcf33')
    },
    {
        name: 'Warped noise',
        grid_size: 8,
        elevation_shader: /* wgsl */ `/* 
 * Here, we use one noise function 
 * to twist the input coordinates of 
 * another noise function.
 */
fn elevation(pos: vec2f) -> f32 {
    let warp_pos = pos*0.5;
    let warp_noise: f32 = simplex_value_2d(
        warp_pos, 1
    );

    /*
     * "unit_vector_2d" function simply takes 
     * a noise value between 0 and 1 and turns 
     * it into a 2D unit vector. There's a 3D
     * version as well that takes two noise 
     * values and returns a 3D unit vector.
     *
     * fn unit_vector_2d(
     *     noise_value: f32
     * ) -> vec2f
     *
     * fn unit_vector_3d(
     *     phi_noise: f32, 
     *     theta_noise: f32
     * ) -> vec3f
     */
    let warp_dir: vec2f = unit_vector_2d(
        warp_noise
    );
    const warp_strength = 0.3;
    
    let noise_pos = pos + 
        warp_strength * warp_dir;
    return simplex_value_2d(noise_pos, 0);
}`,
        color_shader: createColorFunction('#ff2d6c', '#ffcf33')
    },
    {
        name: '3D noise',
        grid_size: 8,
        elevation_shader: /* wgsl */ `/* 
 * Here, "3D" means that the noise 
 * function is evaluated in 3D space 
 * with x and y coordinates coming from 2D 
 * terrain area and the z-coordinate 
 * is fixed to 0.
 */
fn elevation(pos: vec2f) -> f32 {
    const seed = 0;
    const z_coordinate = 0;
    let pos_3d = vec3f(
        pos, z_coordinate
    );

    // Try different noise functions
    return 
    simplex_value_3d(pos_3d, seed);
    // value_3d(pos_3d, seed);
    // perlin_3d(pos_3d, seed);
    // simplex_3d(pos_3d, seed);
    // worley_3d(pos_3d, seed);
    // worley_manhattan_3d(pos_3d, seed);
    // worley_chebyshev_3d(pos_3d, seed);
    // voronoi_edge_3d(pos_3d, seed);
}`,
        color_shader: createColorFunction('#00C7FC', '#FF6A00')
    },
    {
        name: 'Fractal noise',
        grid_size: 8,
        elevation_shader: /* wgsl */ `/* 
 * Here, multiple octaves of noise 
 * are added together. This technique 
 * is called "fractal brownian motion" 
 * or FBM.
 */
fn elevation(pos: vec2f) -> f32 {
    const seed = 0;
    
    const n_octaves = 3;
    const persistence = 0.5;
    const lacunarity = 2;

    let params = FBMParams(
        n_octaves,
        persistence,
        lacunarity
    );
    
    /* 
     * Just add "_fbm" at the end of any 2D 
     * or 3D noise function name shown under 
     * "2D noise" and "3D noise" examples.
     */
    return simplex_value_2d_fbm(
        pos, seed, params
    );
}`,
        color_shader: createColorFunction('#ff2d6c', '#FFFFFF')
    },
    {
        name: 'Canyons & Mountains',
        grid_size: 32,
        elevation_shader: /* wgsl */ `fn elevation(pos: vec2f) -> f32 {
    let warp_2d = unit_vector_2d(
        perlin_2d(pos*3, 0)
    )*0.05;
    
    let warp_3d = vec3f(warp_2d, 0);
    
    var plains = simplex_2d_fbm(
        pos*0.05, 1, FBMParams(3, 0.5, 2)
    );
    var rivers = abs(plains*2 - 1); 
    
    var mountain_area = smoothstep(
        0.6, 1, plains
    );
    let pos_3d = vec3f(pos, 0);

    var mountains = simplex_3d_fbm(
        (pos_3d + warp_3d)*0.2, 0, 
        FBMParams(3, 0.5, 2)
    );
    mountains = 2*smoothstep(0, 1,
        1 - abs(mountains*2 - 1)
    );
    var mountain_valleys = simplex_2d(
        pos*0.4, 0
    );
    
    var canyon_area = smoothstep(
        0.4, 0, plains
    );
    var canyon_border = perlin_2d(pos*0.1, 1);

    canyon_border = smoothstep(
        0, 0.9, canyon_border
    );
    var canyons = perlin_2d(
        (pos + warp_2d)*0.7, 0
    );
    canyons = min(
        abs(canyons*2 - 1) +
        0.7*canyon_border, 
        0.5
    );
    canyons = smoothstep(0.2, 1, canyons);

    return rivers + 
        mountain_area*
        mountain_valleys*
        mountains + 
        canyon_area*canyons;
}`,
        color_shader: /* wgsl */ `fn color(pos: vec2f, 
         elevation: f32,
         gradient: vec2f) -> vec3f {
    const PI = radians(180);

    const water = vec3f(0, 0, 1);
    const grass = vec3f(0.08, 0.70, 0.26);
    const cliff = vec3f(0.5, 0.5, 0.5);
    const up = vec3f(0, 0, 1);

    const water_end = 0.03;
    const grass_start = 0.03;

    const level_end = 0.28*PI;
    const steep_start = 0.32*PI;

    let normal = normalize(
        vec3f(-gradient.xy, 1)
    );

    var ground_cover = water;
    
    if elevation > grass_start {
        ground_cover = grass;
    } else if elevation > water_end {
        ground_cover = mix(
            water, grass,
            (elevation - water_end)/
            (grass_start - water_end)
        );
    }

    let tilt = acos(dot(normal, up));
    var result = ground_cover;

    if tilt > steep_start {
        result = cliff;
    } else if tilt > level_end {
        result = mix(
            ground_cover, cliff,
            (tilt - level_end)/
            (steep_start - level_end)
        );
    }
    return result;
}`
    }
]
