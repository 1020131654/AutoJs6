'ui';

ui.layout(
    <vertical>
        <webview id="web" url="index.html" w="*" h="*"/>
    </vertical>,
);

let web = ui['web'];
let captureReady = false;

web.jsBridge.handle('capture-screenshot', () => {
    if (!captureReady) {
        captureReady = requestScreenCapture();
    }
    if (!captureReady) {
        throw new Error('请求截图权限失败');
    }
    let img = captureScreen();
    if (!img) {
        throw new Error('截图失败');
    }
    try {
        let base64 = images.toBase64(img, 'png', 100);
        return `data:image/png;base64,${base64}`;
    } finally {
        img.shoot();
    }
});
