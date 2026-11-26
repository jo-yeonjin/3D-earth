attribute vec3 aPosition;
attribute vec3 aNormal;

uniform mat4 uModelMatrix;
uniform mat4 uViewMatrix;
uniform mat4 uProjectionMatrix;

varying vec3 vNormal;
varying float vElevation;

void main(){
    vec4 worldPosition = uModelMatrix * vec4(aPosition, 1.0);
    vNormal = normalize(mat3(uModelMatrix) * aNormal);
    vElevation = (length(aPosition) -0.8) / 0.000005;
    vec4 viewPosition = uViewMatrix * worldPosition;
    gl_Position = uProjectionMatrix * viewPosition;
}