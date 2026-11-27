
var canvas;
var gl;
var program;
var texture;

var vBuffer;
var nBuffer;

var modelLoc;
var modelViewLoc;
var projectionLoc;
var lightingLoc;

var numTimesToSubdivide = 6;
var index = 0;

var pointsArray = [];
var normalsArray = [];

var vertexMap;
var triangleVertices;


// 고도 데이터 설정
var heightData;
var heightWidth = 1024;
var heightHeight = 512;

var terrainEnabled = true;
var heightScale = 40;

// 지구 반지름과 고도 범위 (m)
var earthRadius = 6371000;
var maxElevation = 6400;


// 카메라 설정
var theta = 217.5 * Math.PI / 180.0;
var phi = 36.5 * Math.PI / 180.0;

var dr = 5.0 * Math.PI / 180.0;

var radius = 3.0;
var viewSize = 1.5;

var near = -10;
var far = 10;


// 자전 및 조명 설정
var rotationAngle = 0;
var rotationSpeed = 12;

var rotating = false;
var lightingEnabled = false;

var lastTime = null;

var at = vec3(0, 0, 0);
var up = vec3(0, 1, 0);


// 정사면체 초기 정점
var va = vec4(0.0, 0.0, -1.0, 1);
var vb = vec4(0.0, 0.942809, 0.333333, 1);
var vc = vec4(-0.816497, -0.471405, 0.333333, 1);
var vd = vec4(0.816497, -0.471405, 0.333333, 1);


// 지구 이미지 텍스쳐 설정
function configureTexture(image) {

    texture = gl.createTexture();

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);

    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);

    gl.texImage2D(
        gl.TEXTURE_2D, 0, gl.RGB,
        gl.RGB, gl.UNSIGNED_BYTE, image
    );

    gl.texParameteri(
        gl.TEXTURE_2D,
        gl.TEXTURE_MIN_FILTER,
        gl.LINEAR
    );

    gl.texParameteri(
        gl.TEXTURE_2D,
        gl.TEXTURE_MAG_FILTER,
        gl.LINEAR
    );

    gl.texParameteri(
        gl.TEXTURE_2D,
        gl.TEXTURE_WRAP_S,
        gl.CLAMP_TO_EDGE
    );

    gl.texParameteri(
        gl.TEXTURE_2D,
        gl.TEXTURE_WRAP_T,
        gl.CLAMP_TO_EDGE
    );

    gl.uniform1i(
        gl.getUniformLocation(program, "texture"), 0
    );
}


// 고도 이미지 픽셀 정보 읽기
function loadHeightMap(image) {

    var c = document.createElement("canvas");

    c.width = heightWidth;
    c.height = heightHeight;

    var ctx = c.getContext("2d");

    ctx.drawImage(
        image, 0, 0, heightWidth, heightHeight
    );

    heightData = ctx.getImageData(
        0, 0, heightWidth, heightHeight
    ).data;
}


// 고도 이미지의 픽셀 밝기 계산
function getPixelHeight(x, y) {

    x = (x % heightWidth + heightWidth) % heightWidth;

    y = Math.max(
        0, Math.min(heightHeight - 1, y)
    );

    var i = (y * heightWidth + x) * 4;

    var red = heightData[i];
    var green = heightData[i + 1];
    var blue = heightData[i + 2];

    return (red + green + blue) / 3.0;
}


// 위도와 경도에 따른 고도 계산
function getElevation(p) {

    var lon = Math.atan2(-p[2], p[0]);

    var lat = Math.asin(
        Math.max(-1, Math.min(1, p[1]))
    );

    var x = (0.5 + lon / (2 * Math.PI))
            * heightWidth - 0.5;

    var y = (0.5 - lat / Math.PI)
            * heightHeight - 0.5;

    var x0 = Math.floor(x);
    var y0 = Math.floor(y);

    var dx = x - x0;
    var dy = y - y0;

    // 주변 픽셀의 높이를 이용한 보간
    var h0 = getPixelHeight(x0, y0) * (1 - dx)
           + getPixelHeight(x0 + 1, y0) * dx;

    var h1 = getPixelHeight(x0, y0 + 1) * (1 - dx)
           + getPixelHeight(x0 + 1, y0 + 1) * dx;

    var brightness = h0 * (1 - dy) + h1 * dy;

    return brightness / 255.0 * maxElevation;
}


// 변위 함수를 이용하여 정점 위치 변경
function applyElevation(p) {

    var n = normalize(
        vec3(p[0], p[1], p[2])
    );

    var h = terrainEnabled ? getElevation(n) : 0;

    // p' = p + d(u,v)n
    var r = 1.0 + h / earthRadius * heightScale;

    return vec4(
        n[0] * r,
        n[1] * r,
        n[2] * r,
        1.0
    );
}


// 동일한 위치의 정점 관리
function getVertex(p) {

    var key = p.slice(0, 3).map(function(v) {

        return Math.round(v * 1000000);

    }).join(",");

    if (!vertexMap[key]) {

        vertexMap[key] = {
            position: applyElevation(p),
            normal: vec3(0, 0, 0)
        };
    }

    return vertexMap[key];
}


// 삼각형 정점 저장 및 법선 계산
function triangle(a, b, c) {

    var v1 = getVertex(a);
    var v2 = getVertex(b);
    var v3 = getVertex(c);

    var p1 = v1.position.slice(0, 3);
    var p2 = v2.position.slice(0, 3);
    var p3 = v3.position.slice(0, 3);

    // 삼각형의 두 변을 이용하여 법선 계산
    var edge1 = subtract(p2, p1);
    var edge2 = subtract(p3, p1);

    var n = cross(edge1, edge2);

    // 법선 벡터가 바깥쪽을 향하도록 설정
    if (dot(n, p1) < 0) {

        n = vec3(-n[0], -n[1], -n[2]);
    }

    // 인접한 삼각형의 법선 합산
    v1.normal = add(v1.normal, n);
    v2.normal = add(v2.normal, n);
    v3.normal = add(v3.normal, n);

    triangleVertices.push(v1, v2, v3);
}


// 삼각형 재귀 분할
function divideTriangle(a, b, c, count) {

    if (count > 0) {

        var ab = mix(a, b, 0.5);
        var ac = mix(a, c, 0.5);
        var bc = mix(b, c, 0.5);

        ab = normalize(ab, true);
        ac = normalize(ac, true);
        bc = normalize(bc, true);

        divideTriangle(a, ab, ac, count - 1);
        divideTriangle(ab, b, bc, count - 1);
        divideTriangle(bc, c, ac, count - 1);
        divideTriangle(ab, bc, ac, count - 1);

    } else {

        triangle(a, b, c);
    }
}


// 정사면체를 분할하여 구 생성
function tetrahedron(a, b, c, d, n) {

    divideTriangle(a, b, c, n);
    divideTriangle(d, c, b, n);
    divideTriangle(a, d, b, n);
    divideTriangle(a, c, d, n);
}


// 지구 모델 다시 생성
function updateSphere() {

    vertexMap = Object.create(null);
    triangleVertices = [];

    pointsArray = [];
    normalsArray = [];

    tetrahedron(
        va, vb, vc, vd, numTimesToSubdivide
    );

    // 합산된 법선 벡터 정규화
    Object.keys(vertexMap).forEach(function(key) {

        var v = vertexMap[key];

        v.normal = normalize(v.normal);
    });

    // 정점 위치와 법선 벡터 배열 생성
    triangleVertices.forEach(function(v) {

        pointsArray.push(v.position);
        normalsArray.push(v.normal);
    });

    index = pointsArray.length;

    // 정점 버퍼
    gl.bindBuffer(gl.ARRAY_BUFFER, vBuffer);

    gl.bufferData(
        gl.ARRAY_BUFFER,
        flatten(pointsArray),
        gl.STATIC_DRAW
    );

    // 법선 벡터 버퍼
    gl.bindBuffer(gl.ARRAY_BUFFER, nBuffer);

    gl.bufferData(
        gl.ARRAY_BUFFER,
        flatten(normalsArray),
        gl.STATIC_DRAW
    );

    document.getElementById("Info").textContent =
        "분할 수: " + numTimesToSubdivide +
        " / 삼각형: " + (index / 3).toLocaleString() +
        "개 / 고도 적용: " +
        (terrainEnabled ? "ON" : "OFF");
}


// 버퍼와 Shader의 attribute 연결
function bindAttribute(buffer, name, size) {

    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);

    var loc = gl.getAttribLocation(program, name);

    gl.vertexAttribPointer(
        loc, size, gl.FLOAT, false, 0, 0
    );

    gl.enableVertexAttribArray(loc);
}


// 초기화
window.onload = function init() {

    canvas = document.getElementById("gl-canvas");

    gl = WebGLUtils.setupWebGL(canvas);

    if (!gl) {
        alert("WebGL을 사용할 수 없습니다.");
        return;
    }

    gl.viewport(
        0, 0, canvas.width, canvas.height
    );

    // 배경색을 흰색으로 설정
    gl.clearColor(1.0, 1.0, 1.0, 1.0);

    gl.enable(gl.DEPTH_TEST);


    // Shader 초기화
    program = initShaders(
        gl,
        "vertex-shader",
        "fragment-shader"
    );

    if (!program) {
        return;
    }

    gl.useProgram(program);


    // 이미지 불러오기
    var image = document.getElementById("texImage");

    var heightImage =
        document.getElementById("heightImage");

    if (!image.naturalWidth ||
        !heightImage.naturalWidth) {

        alert("earth.png와 height.jpg 파일을 확인해 주세요.");

        return;
    }

    configureTexture(image);
    loadHeightMap(heightImage);


    // 정점 및 법선 버퍼 생성
    vBuffer = gl.createBuffer();
    nBuffer = gl.createBuffer();

    updateSphere();

    bindAttribute(vBuffer, "vPosition", 4);
    bindAttribute(nBuffer, "vNormal", 3);


    // 행렬 및 조명 변수 연결
    modelLoc = gl.getUniformLocation(
        program, "modelMatrix"
    );

    modelViewLoc = gl.getUniformLocation(
        program, "modelViewMatrix"
    );

    projectionLoc = gl.getUniformLocation(
        program, "projectionMatrix"
    );

    lightingLoc = gl.getUniformLocation(
        program, "lightingEnabled"
    );


    // 태양빛의 방향 설정
    // 광원은 지구와 함께 회전하지 않음
    gl.uniform3fv(
        gl.getUniformLocation(program, "lightDirection"),
        flatten(vec3(-1.0, 0.5, -0.4))
    );


    // 확대
    document.getElementById("Button0").onclick = function() {

        viewSize = Math.max(0.5, viewSize * 0.85);
    };


    // 축소
    document.getElementById("Button1").onclick = function() {

        viewSize = Math.min(5.0, viewSize * 1.15);
    };


    // 좌측 회전
    document.getElementById("Button2").onclick = function() {

        theta += dr;
    };


    // 우측 회전
    document.getElementById("Button3").onclick = function() {

        theta -= dr;
    };


    // 위쪽 회전
    document.getElementById("Button4").onclick = function() {

        phi = Math.min(
            phi + dr, Math.PI / 2 - 0.01
        );
    };


    // 아래쪽 회전
    document.getElementById("Button5").onclick = function() {

        phi = Math.max(
            phi - dr, -Math.PI / 2 + 0.01
        );
    };


    // 분할 수 증가
    document.getElementById("Button6").onclick = function() {

        if (numTimesToSubdivide < 7) {

            numTimesToSubdivide++;

            updateSphere();
        }
    };


    // 분할 수 감소
    document.getElementById("Button7").onclick = function() {

        if (numTimesToSubdivide > 0) {

            numTimesToSubdivide--;

            updateSphere();
        }
    };


    // 고도 적용 ON/OFF
    document.getElementById("TerrainButton").onclick = function() {

        terrainEnabled = !terrainEnabled;

        this.textContent = terrainEnabled
            ? "고도 적용 끄기"
            : "고도 적용 켜기";

        updateSphere();
    };


    // 고도 확대 배율 표시
    document.getElementById("HeightSlider").oninput = function() {

        document.getElementById("HeightValue").textContent =
            this.value + "배";
    };


    // 고도 확대 배율 변경
    document.getElementById("HeightSlider").onchange = function() {

        heightScale = Number(this.value);

        updateSphere();
    };


    // 자동 자전 시작 및 정지
    document.getElementById("RotationButton").onclick = function() {

        rotating = !rotating;

        this.textContent = rotating
            ? "자동 자전 정지"
            : "자동 자전 시작";
    };


    // 자전 속도 조절
    document.getElementById("SpeedSlider").oninput = function() {

        rotationSpeed = Number(this.value);

        document.getElementById("SpeedValue").textContent =
            this.value + "도/초";
    };


    // 조명 ON/OFF
    document.getElementById("LightButton").onclick = function() {

        lightingEnabled = !lightingEnabled;

        this.textContent = lightingEnabled
            ? "조명 끄기"
            : "조명 켜기";
    };


    // 대한민국 중심 초기 시점으로 복귀
    document.getElementById("ResetButton").onclick = function() {

        theta = 217.5 * Math.PI / 180.0;
        phi = 36.5 * Math.PI / 180.0;

        rotationAngle = 0;
        viewSize = 1.5;

        rotating = false;

        document.getElementById("RotationButton").textContent =
            "자동 자전 시작";
    };


    requestAnimationFrame(render);
};


// 렌더링
function render(time) {

    // 프레임 사이의 시간 차 계산
    var dt = lastTime === null
        ? 0
        : Math.min((time - lastTime) / 1000.0, 0.1);

    lastTime = time;


    // 지구 자전 각도 변경
    if (rotating) {

        rotationAngle =
            (rotationAngle + rotationSpeed * dt) % 360;
    }


    gl.clear(
        gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT
    );


    // 카메라 위치 계산
    var eye = vec3(
        radius * Math.cos(phi) * Math.sin(theta),
        radius * Math.sin(phi),
        radius * Math.cos(phi) * Math.cos(theta)
    );


    // 모델-뷰 행렬
    var modelViewMatrix = lookAt(eye, at, up);


    // 직교 투영 행렬
    var projectionMatrix = ortho(
        -viewSize, viewSize,
        -viewSize, viewSize,
        near, far
    );


    // Y축을 중심으로 지구 자전
    var modelMatrix = rotate(
        rotationAngle, vec3(0, 1, 0)
    );


    gl.uniformMatrix4fv(
        modelLoc,
        false,
        flatten(modelMatrix)
    );

    gl.uniformMatrix4fv(
        modelViewLoc,
        false,
        flatten(modelViewMatrix)
    );

    gl.uniformMatrix4fv(
        projectionLoc,
        false,
        flatten(projectionMatrix)
    );


    // 조명 적용 여부 전달
    gl.uniform1i(
        lightingLoc,
        lightingEnabled ? 1 : 0
    );


    // 지구 렌더링
    gl.drawArrays(
        gl.TRIANGLES, 0, index
    );

    requestAnimationFrame(render);
}
