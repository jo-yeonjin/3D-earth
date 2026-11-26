const canvas = document.getElementById("earthCanvas");
const gl = canvas.getContext("webgl"); // WebGL 컨텍스트 가져옴


if(!gl){
    alert("WebGL을 지원하지 않음");
    throw new Error("WebGL initialization failed")
}

canvas.width = 900; //Canvas 크기 설정
canvas.height = 600;

function createRotationY(angle){
    const c = Math.cos(angle);
    const s = Math.sin(angle);

    return new Float32Array([
        c, 0, -s, 0,
        0, 1, 0, 0,
        s, 0, c, 0,
        0, 0, 0, 1
    ]);
}

function createRotationX(angle){
    const c = Math.cos(angle);
    const s = Math.sin(angle);

    return new Float32Array([
        1, 0, 0, 0,
        0, c, s, 0,
        0,-s, c, 0,
        0, 0, 0, 1
    ]);
}

function multiplyMatrices(a, b){
    const result = new Float32Array(16);

    for(let col = 0; col < 4; col++){
        for(let row = 0; row < 4; row++){
            for(let k = 0; k < 4; k++){
                result[col * 4 + row] += a[k * 4 + row] * b[col * 4 + k];
            }
        }
    }
    return result;
}

function createPerspective(fov, aspect, near, far){
    const f = 1.0 / Math.tan(fov/2);

    const nf = 1/ (near - far);

    return new Float32Array([
        f/aspect, 0, 0, 0,
        0, f, 0, 0,
        0, 0, (far + near) * nf, -1,
        0, 0, 2*far*near*nf, 0
    ]);
}

function createViewMatrix(eye, target, up){
    const zAxis = normalize([ // 카메라가 바라보는 방향
        eye[0] - target[0],
        eye[1] - target[1],
        eye[2] - target[2],
    ]);

    const xAxis = normalize([ // 카메라의 오른쪽 방향
        up[1] * zAxis[2] - up[2] * zAxis[1],
        up[2] * zAxis[0] - up[0] * zAxis[2],
        up[0] * zAxis[1] - up[1] * zAxis[0],
    ]);

    const yAxis = [
        zAxis[1] * xAxis[2] - zAxis[2] * xAxis[1],
        zAxis[2] * xAxis[0] - zAxis[0] * xAxis[2],
        zAxis[0] * xAxis[1] - zAxis[1] * xAxis[0],
    ];

    return new Float32Array([
        xAxis[0], yAxis[0], zAxis[0], 0,
        xAxis[1], yAxis[1], zAxis[1], 0,
        xAxis[2], yAxis[2], zAxis[2], 0,
        -dot(xAxis, eye),
        -dot(yAxis, eye),
        -dot(zAxis, eye),
        1
    ]);
}

function normalize(v){ // 벡터의 길이를 1로 만드는 함수
    const length = Math.hypot(v[0], v[1], v[2]);

    return v.map(value => value / length);
}

function dot(a, b){ // 두 벡터를 내적하는 함수
    return a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
}

async function main(){
    // 외부 셰이더 파일 불러오기
    const [vertexShaderSource, fragmentShaderSource] = await Promise.all([fetch("shaders/earth.vert").then(response => {
        if(!response.ok) throw new Error("earth.vert 로딩 실패");
        return response.text();
    }),

    fetch("shaders/earth.frag").then(response => {
        if(!response.ok) throw new Error("earth.frag 로딩 실패");
        return response.text();
    })
    ]);

function createShader(gl, type, source){ // 셰이더 객체 생성
    const shader = gl.createShader(type); 

    gl.shaderSource(shader, source); // 셰이더 소스 코드 전달

    gl.compileShader(shader); // 셰이더 컴파일

    if(!gl.getShaderParameter(shader, gl.COMPILE_STATUS)){ // 컴파일 성공 여부 확인
        console.error(gl.getShaderInfoLog(shader)); // 오류 메시지 확인
        gl.deleteShader(shader);
        return null;
    }

    return shader;
}

const vertexShader = createShader(
    gl, gl.VERTEX_SHADER, vertexShaderSource
);

const fragmentShader = createShader(
    gl, gl.FRAGMENT_SHADER, fragmentShaderSource
);

if(!vertexShader || !fragmentShader){
    throw new Error("Shader compilation failed");
}

const program = gl.createProgram();

gl.attachShader(program, vertexShader);
gl.attachShader(program, fragmentShader);

gl.linkProgram(program);

if(!gl.getProgramParameter(program, gl.LINK_STATUS)){
    console.error(gl.getProgramInfoLog(program));
    throw new Error("Program linking failed")
}

gl.useProgram(program);

let rotationX = 0;
let rotationY = 0;

const modelMatrixLocation = gl.getUniformLocation(program, "uModelMatrix");


function updateModelMatrix(){
    const rotationMatrixX = createRotationX(rotationX);
    const rotationMatrixY = createRotationY(rotationY);

    const modelMatrix = multiplyMatrices(
        rotationMatrixY,
        rotationMatrixX
    );

    gl.uniformMatrix4fv(modelMatrixLocation, false, modelMatrix);
}

const projectionMatrixLocation = gl.getUniformLocation(program, "uProjectionMatrix");

const projectionMatrix = createPerspective(Math.PI / 3, canvas.width / canvas.height, 0.1, 100);

gl.uniformMatrix4fv(projectionMatrixLocation, false, projectionMatrix);

const viewMatrixLocation = gl.getUniformLocation(program, "uViewMatrix");

let cameraDistance = 3; // 카메라 거리

function updateViewMatrix(){
    const viewMatirx = createViewMatrix(
    [0, 0, cameraDistance], // 카메라 위치
    [0, 0, 0], // 바라보는 지점
    [0, 1, 0] // 카메라 위쪽 방향
    );

    gl.uniformMatrix4fv(viewMatrixLocation, false, viewMatirx);
}

updateModelMatrix();

let isDragging = false;
let previousMouseX = 0;
let previousMouseY = 0;

const rotationSpeed = 0.005;

function createTerrainChunks(radius, latitudeBands, longitudeBands, elevationData){
    const chunks = [];
    const elevationScale = 0.000005;

    // 한 구간에 포함할 위도 밴드 수
    const bandPerChunk = 32;

    const vertexCount  = (latitudeBands + 1) * (longitudeBands + 1);

    // 전체 지형의 정점 배열
    const globalVertices = new Float32Array(vertexCount * 3);

    // 전체 지형의 법선 배열
    const globalNormals = new Float32Array(vertexCount * 3);


    // 전체 지구 정점 생성
    for (let lat = 0; lat <= latitudeBands; lat++){
        const phi = (lat/latitudeBands) * Math.PI;
        const dataRow = Math.min(lat, 359);

           
        for(let lon = 0; lon <=  longitudeBands; lon++){ // 경도 방향으로 이동
            const theta = (lon / longitudeBands) * 2 * Math.PI; // 경도 각도를 라디안으로 변환

            // ETOPO의 경도 방향 인덱스
            const dataCol = (lon+360) % 720;
            // 고도 데이터 배열에서 해당 위치의 고도    가져오기
            const elevationIndex  = dataRow * 720 + dataCol;
            const elevation = elevationData[elevationIndex];
            
            // 고도에 따라 반지름 변경
            const vertexRadius = radius + elevation * elevationScale;

            const x = vertexRadius * Math.sin(phi) * Math.sin(theta);
            const y = vertexRadius * Math.cos(phi);
            const z = vertexRadius * Math.sin(phi) * Math.cos(theta);

            const vertexIndex = lat * (longitudeBands + 1) + lon;
            const offset = vertexIndex * 3;

            globalVertices[offset] = x;
            globalVertices[offset + 1] = y;
            globalVertices[offset + 2] = z;

        }
    }

    // 전체 지형이 삼각형을 이용해 법선 계산
    for(let lat = 0; lat < latitudeBands; lat++){
        for(let lon = 0; lon < longitudeBands; lon++){

            const a = lat * (longitudeBands + 1) + lon;
            const b = a + longitudeBands + 1;
            const c = a + 1;
            const d = b + 1;

            // 첫 번째 삼각형
            calculateNormal(a, b, c);
            // 두 번째 삼각형
             calculateNormal(c, b, d);
        }
    }

    // 법선 정규화
    for(let i = 0; i < vertexCount; i++){
        const offset = i * 3;

        const nx = globalNormals[offset];
        const ny = globalNormals[offset + 1];
        const nz = globalNormals[offset + 2];

        const length = Math.sqrt(nx * nx + ny * ny + nz * nz);

        if(length > 0){
            globalNormals[offset] /= length;
            globalNormals[offset + 1] /= length;
            globalNormals[offset + 2] /= length;

        }
    }

    // 경도 이음새의 법선 통일
    for(let lat = 0; lat <= latitudeBands; lat++){
        const first = lat * (longitudeBands + 1) * 3;
        const last = first + longitudeBands * 3;

        const nx = globalNormals[first] + globalNormals[last];
        const ny = globalNormals[first + 1] + globalNormals[last + 1];
        const nz = globalNormals[first + 2] + globalNormals[last + 2];

        const length = Math.sqrt(nx * nx + ny * ny + nz * nz);

        if(length > 0){
            globalNormals[first] = nx / length;
            globalNormals[first + 1] = ny / length;
            globalNormals[first + 2] = nz / length;

            globalNormals[last] = nx / length;
            globalNormals[last + 1] = ny / length;
            globalNormals[last + 2] = nz / length;
        }
    }

    // 전체 정점과 법선을 청크별로 분배
    for(let startLat = 0; startLat < latitudeBands; startLat += bandPerChunk){
        const endLat = Math.min(startLat + bandPerChunk, latitudeBands);

        const vertices = [];
        const normals = [];
        const indices = [];

        // 해당 청크의 정점과 법선 복사
        for(let lat = startLat; lat <= endLat; lat++){
            for(let lon = 0; lon <= longitudeBands; lon++){
                const globalIndex = lat * (longitudeBands + 1) + lon;
                const offset = globalIndex * 3;

                vertices.push(
                    globalVertices[offset],
                    globalVertices[offset + 1],
                    globalVertices[offset + 2]
                );

                normals.push(
                    globalNormals[offset],
                    globalNormals[offset + 1],
                    globalNormals[offset + 2]
                );
            }
        }
        const chunkLatitudeBands = endLat - startLat;

        // 청크 내부 인덱스 생성
        for(let lat = 0; lat < chunkLatitudeBands; lat++){
            for(let lon = 0; lon < longitudeBands; lon++){

                const a = lat * (longitudeBands + 1) + lon;
                const b = a + longitudeBands + 1;
                const c = a + 1;
                const d = b + 1;

                indices.push(a, b, c);
                indices.push(c, b, d);
            }
        }
        chunks.push({
            vertices: new Float32Array(vertices),
            indices: new Uint16Array(indices),
            normals: new Float32Array(normals)

        });
            
    }
    return chunks;

    // 삼각형의 면 법선을 계산하고 세 정점에 누적
    function calculateNormal(a, b, c){
        const aOffset = a * 3;
        const bOffset = b * 3;
        const cOffset = c * 3;

        // A, B, C 정점의 좌표
        const ax = globalVertices[aOffset];
        const ay = globalVertices[aOffset + 1];
        const az = globalVertices[aOffset + 2];

        const bx = globalVertices[bOffset];
        const by = globalVertices[bOffset + 1];
        const bz = globalVertices[bOffset + 2];

        const cx = globalVertices[cOffset];
        const cy = globalVertices[cOffset + 1];
        const cz = globalVertices[cOffset + 2];

        // AB 벡터
        const abx = bx - ax;
        const aby = by - ay;
        const abz = bz - az;

        // AC 벡터
        const acx = cx - ax;
        const acy = cy - ay;
        const acz = cz - az;

        // 외적을 이용해 면 법선 계산
        let nx = aby * acz - abz * acy;
        let ny = abz * acx - abx * acz;
        let nz = abx * acy - aby * acx;

        // 법선이 지구 바깥쪽을 향하도록 확인
        const centerX = (ax + bx + cx) / 3;
        const centerY = (ay + by + cy) / 3;
        const centerZ = (az + bz + cz) / 3;

        const dot = nx * centerX + ny * centerY+ nz * centerZ;

        if(dot < 0){
            nx = -nx;
            ny = -ny;
            nz = -nz;
        }

        // 세 정점에 면 법선 누적
        for(const vertex of [a, b, c]){
            const offset = vertex * 3;

            globalNormals[offset] += nx;
            globalNormals[offset + 1] += ny;
            globalNormals[offset + 2] += nz;
        }
    }  
}   

function createSphereIndices(latitudeBands, longitudeBands){
    const indices = [];

    for(let lat = 0; lat < latitudeBands; lat++){
        for(let lon = 0; lon < longitudeBands; lon++){
            const a = lat * (longitudeBands + 1) + lon;
            const b = a + longitudeBands + 1;
            const c = a + 1;
            const d = b + 1; 
            // 현재 격자의 네 정점 번호

            // 사각형을 두 개의 삼각형으로 분할
            indices.push(a, b, c);
            indices.push(c, b, d);
        }
    }
    return new Uint16Array(indices);
}

const latitudeBands = 360;
const longitudeBands = 720;

const positionLocation = gl.getAttribLocation(program, "aPosition");
const normalLocation = gl.getAttribLocation(program, "aNormal");

gl.enableVertexAttribArray(positionLocation);
gl.enableVertexAttribArray(normalLocation);

gl.viewport(0, 0, canvas.width, canvas.height);
gl.enable(gl.DEPTH_TEST);
gl.clearColor(0.03, 0.05, 0.10, 1.0);

let terrainBuffers = [];

function render(){
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    updateModelMatrix();

    for(const chunk of terrainBuffers){

        // 정점 위치 연결
        gl.bindBuffer(gl.ARRAY_BUFFER, chunk.vertexBuffer);
        gl.vertexAttribPointer(positionLocation, 3, gl.FLOAT, false, 0, 0);

        // 법선 방향 연결
        gl.bindBuffer(gl.ARRAY_BUFFER, chunk.normalBuffer);
        gl.vertexAttribPointer(normalLocation, 3, gl.FLOAT, false, 0, 0);

        // 인덱스 연결
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, chunk.indexBuffer);

        gl.drawElements(
            gl.TRIANGLES,
            chunk.indexCount,
            gl.UNSIGNED_SHORT,
            0
        );
    }
}

canvas.addEventListener("pointerdown", (event) =>{
    isDragging = true;

    previousMouseX = event.clientX;
    previousMouseY = event.clientY;

    canvas.setPointerCapture(event.pointerId);
});

canvas.addEventListener("pointermove", (event) => {
    if(!isDragging) return;

    const deltaX = event.clientX - previousMouseX;
    const deltaY = event.clientY - previousMouseY;

    rotationY += deltaX * rotationSpeed;
    rotationX += deltaY * rotationSpeed;

    console.log("마우스 이동:", deltaX, deltaY);

    rotationX = Math.max(-Math.PI/2, Math.min(Math.PI/2,rotationX)); // 화면이 지나치게 뒤집히는 것을 방지

    previousMouseX = event.clientX;
    previousMouseY = event.clientY;

    render();
});

canvas.addEventListener("wheel", (event) => {
    event.preventDefault();

    console.log("Wheel detected:", event.deltaY);

    cameraDistance += event.deltaY * 0.005; // 휠 방향에 따라 카메라 거리 변경
    cameraDistance = Math.max(1.5, Math.min(8, cameraDistance)); // 줌 범위 제한

    console.log("Camera distance:", cameraDistance);

    updateViewMatrix();
    render();
}, {passive: false});

canvas.addEventListener("pointerup", () =>{
    isDragging = false;
});

canvas.addEventListener("pointercancel", ()=> {
    isDragging = false;
});

async function loadElevationData(){
    try{
        const response = await fetch(
            "data/etopo_720x360.bin"
        );
    

    if (!response.ok){
        throw new Error("고도 데이터를 불러오지 못했습니다.");
    }

    const buffer = await response.arrayBuffer();

    // Float32 배열로 변환
    const elevationData = new Float32Array(buffer);

    console.log("고도 데이터 로딩 완료");
    console.log("데이터 개수:", elevationData.length);
    console.log("첫 번째 고도값 ;", elevationData[0]);

    let minElevation = Infinity;
    let maxElevation = -Infinity;

    for(let i = 0; i < elevationData.length; i++){
        const value = elevationData[i];

        if (!Number.isFinite(value)) continue;

        minElevation = Math.min(minElevation, value);
        maxElevation = Math.max(maxElevation, value);
    }

    console.log("최저 고도:", minElevation);
    console.log("최고 고도:", maxElevation);

    return elevationData;

    }catch (error){
        console.error("고도 데이터 로딩 오류:", error);
    }
}

async function initEarth(){
    const elevationData = await loadElevationData();

    if (!elevationData) return;

    const latitudeBands = 360;
    const longitudeBands = 720;

    const terrainChunks = createTerrainChunks(0.8, latitudeBands, longitudeBands, elevationData);

    console.log("지형 청크 수: ", terrainChunks.length);
    console.log("첫 번째 청크 정점 수:", terrainChunks[0].vertices.length / 3);

    // 각 청크의 GPU 버퍼 생성
    terrainBuffers = terrainChunks.map(chunk => {

        // 정점 버퍼
        const vertexBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, chunk.vertices, gl.STATIC_DRAW);

        // 법선 버퍼
        const normalBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, normalBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, chunk.normals, gl.STATIC_DRAW);

        // 인덱스 버퍼
        const indexBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, chunk.indices, gl.STATIC_DRAW);

        return{
            vertexBuffer, normalBuffer, indexBuffer, indexCount: chunk.indices.length
        };
    
    });

    updateViewMatrix();
    render();
}

initEarth();
}
main().catch(error => {
    console.error("초기화 오류:", error);
});