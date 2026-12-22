"""Remove as assinaturas da autora nas imagens das robôs (art/source/robos), preenchendo com o fundo.

Só os traços da assinatura entram na máscara (pixels que destoam do fundo vizinho), e o
preenchimento usa inpainting (OpenCV) para continuar a textura ao redor.
Uso: python3 tools/remove_signatures.py   (idempotente: rodar de novo não estraga nada)
"""
import cv2
import numpy as np

# arquivo -> caixa (x0, y0, x1, y1) da assinatura
SIGS = {"r01.png": (636, 560, 750, 660), "r09.png": (0, 750, 95, 768), "r20.png": (695, 745, 768, 768)}

for name, (x0, y0, x1, y1) in SIGS.items():
    path = f"art/source/robos/{name}"
    img = cv2.imread(path, cv2.IMREAD_UNCHANGED)
    bgr = img[..., :3]
    roi = bgr[y0:y1, x0:x1].astype(int)
    bgc = np.median(roi.reshape(-1, 3), 0)  # cor do fundo na caixa
    diff = np.abs(roi - bgc).sum(2)
    m = (diff > 28).astype(np.uint8) * 255
    m = cv2.dilate(m, np.ones((3, 3), np.uint8), iterations=2)
    mask = np.zeros(bgr.shape[:2], np.uint8)
    mask[y0:y1, x0:x1] = m
    if name == "r01.png":  # a caixa encosta no glúteo (roxo): não mexe no desenho
        hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
        mask[(hsv[..., 1] > 90) & (hsv[..., 2] > 60)] = 0
    out = cv2.inpaint(np.ascontiguousarray(bgr), mask, 5, cv2.INPAINT_TELEA)
    img[..., :3] = out
    cv2.imwrite(path, img)
    print(name, int((mask > 0).sum()), "px")
