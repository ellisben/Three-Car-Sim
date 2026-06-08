// ------------ UI MENU COMPONENT -------------------------------------------------------

export function createUIMenu() {
    const uiMenu = document.createElement('div');
    uiMenu.style.position = 'fixed';
    uiMenu.style.top = '10px';
    uiMenu.style.left = '10px';
    uiMenu.style.color = '#ffffff';
    uiMenu.style.fontFamily = 'Arial, sans-serif';
    uiMenu.style.fontSize = '16px';
    uiMenu.style.backgroundColor = 'rgba(0, 0, 0, 0.5)';
    uiMenu.style.padding = '10px 15px';
    uiMenu.style.borderRadius = '5px';
    uiMenu.style.pointerEvents = 'none';
    uiMenu.innerHTML = '• WASD to move<br>• Shift to boost<br>• C to spawn in / change camera';
    document.body.appendChild(uiMenu);
}
