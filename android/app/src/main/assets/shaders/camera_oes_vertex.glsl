#version 100
// DuoCapture OES Vertex Shader
// Transforms input quad coordinates and applies SurfaceTexture + Crop matrices.

attribute vec4 aPosition;
attribute vec4 aTextureCoord;

uniform mat4 uTexMatrix;
uniform mat4 uCropMatrix;

varying vec2 vTextureCoord;

void main() {
    gl_Position = aPosition;
    // Map texture coordinate through SurfaceTexture orientation matrix, then crop matrix
    vec4 transformedCoord = uTexMatrix * aTextureCoord;
    vec4 croppedCoord = uCropMatrix * transformedCoord;
    vTextureCoord = croppedCoord.xy;
}
