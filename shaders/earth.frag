 precision mediump float;

varying vec3 vNormal;
varying float vElevation;

// 고도에 따른 지형 색상 결정
vec3 getTerrainColor(float h){
    // 깊은 바다
    if(h < -4000.0){
        return mix(vec3(0.02, 0.05, 0.25), vec3(0.02, 0.20, 0.55), smoothstep(-8713.0, -4000.0, h));
    }

    // 얕은 바다
    if(h < -2000.0){
        return mix(vec3(0.02, 0.20, 0.55), vec3(0.05, 0.45, 0.70), smoothstep(-4000.0, -2000.0, h));
    }

    // 해안 및 저지대
    if(h < 0.0){
        return mix(vec3(0.05, 0.45, 0.70), vec3(0.85, 0.80, 0.55), smoothstep(-2000.0, 0.0, h));
    }
    // 해안에서 저지대로 이어지는 색상
    if (h < 200.0) {
        return mix(vec3(0.85, 0.80, 0.55), vec3(0.15, 0.45, 0.15), smoothstep(0.0, 200.0, h));
    }

    // 저지대
    if(h < 1000.0){
        return mix(vec3(0.15, 0.45, 0.15), vec3(0.35, 0.60, 0.20), smoothstep(0.0, 1000.0, h));
    }
    // 중간 고도
    if(h < 3000.0){
        return mix(vec3(0.35, 0.60, 0.20), vec3(0.55, 0.40, 0.22), smoothstep(1000.0, 3000.0, h));
    }
    // 높은 산지
    if(h < 4500.0){
        return mix(vec3(0.55, 0.40, 0.22), vec3(0.65, 0.65, 0.60), smoothstep(3000.0, 4500.0, h));
    }
    
    // 고산 및 눈
    return vec3(0.95, 0.95, 0.95);
}
    
void main(){
    // 광원 방향
    vec3 lightDirection = normalize(vec3(-0.5, 0.5, 1.0));

    // 표면 법선
    vec3 normal = normalize(vNormal);

    // Lambert 확산광
    float diffuse = max(dot(normal, lightDirection),0.0);

    // 주변광 + 확산광
    float ambient = 0.3;
    float lighting = ambient + diffuse * 0.7;

    // 지형 색상
    vec3 terrainColor = getTerrainColor(vElevation);

    // 최종 색상
    vec3 finalColor = terrainColor * lighting;

    gl_FragColor = vec4(finalColor, 1.0);
}
