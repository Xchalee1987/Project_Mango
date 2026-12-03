import base64
import io
import pathlib
from pathlib import Path

# Fix path สำหรับ Windows
temp = pathlib.PosixPath
pathlib.PosixPath = pathlib.WindowsPath

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from PIL import Image
import torch

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 1. โหลด Model ตัวที่ 1: แยกสายพันธุ์
model_variety = torch.hub.load(
    'ultralytics/yolov5', 
    'custom', 
    path='../../AI_model/bestV5.pt', 
    force_reload=False
)
model_variety.conf = 0.5 
model_variety.iou = 0.45 
model_variety.max_det = 10

# 2. โหลด Model ตัวที่ 2: ตรวจจับจุดบกพร่อง/รอยตำหนิ (Defects)
model_defects = torch.hub.load(
    'ultralytics/yolov5', 
    'custom', 
    path='../../AI_model/bestV5_rotten.pt', 
    force_reload=False
)
model_defects.conf = 0.40 
model_defects.iou = 0.45

def calculate_iou(box1, box2):
    """คำนวณอัตราส่วนการทับซ้อน (Intersection over Union) ระหว่าง 2 กล่อง"""
    x1 = max(box1[0], box2[0])
    y1 = max(box1[1], box2[1])
    x2 = min(box1[2], box2[2])
    y2 = min(box1[3], box2[3])

    intersection = max(0, x2 - x1) * max(0, y2 - y1)
    area1 = (box1[2] - box1[0]) * (box1[3] - box1[1])
    area2 = (box2[2] - box2[0]) * (box2[3] - box2[1])
    union = area1 + area2 - intersection

    return intersection / union if union > 0 else 0

def filter_duplicate_boxes(boxes_list, iou_threshold=0.2):
    """เรียงลำดับตาม Confidence แล้วลบกล่องที่ทับซ้อนกันออกเด็ดขาด"""
    sorted_boxes = sorted(boxes_list, key=lambda x: x['confidence'], reverse=True)
    filtered = []

    for item in sorted_boxes:
        keep = True
        for existing in filtered:
            # ถ้ากล่องทับกันเกิน threshold ให้ตัดออกทันที
            if calculate_iou(item['box'], existing['box']) > iou_threshold:
                keep = False
                break
        if keep:
            filtered.append(item)

    return filtered

class ImageRequest(BaseModel):
    image: str

@app.post("/predict")
async def predict(data: ImageRequest):
    try:
        image_bytes = base64.b64decode(data.image)
        if not image_bytes:
            raise HTTPException(status_code=400, detail="Empty image data")

        image = Image.open(io.BytesIO(image_bytes)).convert("RGB")

        # 1. รันโมเดลแยกสายพันธุ์
        results_v = model_variety(image)
        df_v = results_v.pandas().xyxy[0]

        raw_varieties = []
        for _, row in df_v.iterrows():
            raw_varieties.append({
                "class_id": int(row['class']),
                "class_name": str(row['name']),
                "confidence": round(float(row['confidence']), 2),
                "box": [
                    round(float(row['xmin']), 2),
                    round(float(row['ymin']), 2),
                    round(float(row['xmax']), 2),
                    round(float(row['ymax']), 2)
                ]
            })

        # กรอง Bounding Box ของสายพันธุ์ไม่ให้ซ้อนทับกัน (ลด threshold เหลือ 0.2)
        varieties = filter_duplicate_boxes(raw_varieties, iou_threshold=0.2)

        # 2. รันโมเดลตรวจจับจุดบกพร่อง/ตำหนิ
        all_defects = []
        defective_fruit_count = 0  # นับจำนวนผลไม้ที่มีตำหนิ

        for var in varieties:
            v_xmin, v_ymin, v_xmax, v_ymax = var['box']
            cropped_img = image.crop((v_xmin, v_ymin, v_xmax, v_ymax))
            
            crop_results = model_defects(cropped_img)
            df_d = crop_results.pandas().xyxy[0]
            
            has_defect = False

            for _, row in df_d.iterrows():
                c_name = str(row['name'])
                
                # --- จุดสำคัญ: กรองเฉพาะคลาสที่เป็นตำหนิ/ผลเสียจริงเท่านั้น ---
                # ข้ามคลาสที่เป็น "Good_" เพื่อไม่ให้นำมาคิดเป็นตำหนิ
                if c_name.startswith("Good_"):
                    continue

                has_defect = True

                crop_xmin = float(row['xmin'])
                crop_ymin = float(row['ymin'])
                crop_xmax = float(row['xmax'])
                crop_ymax = float(row['ymax'])
                
                original_xmin = crop_xmin + v_xmin
                original_ymin = crop_ymin + v_ymin
                original_xmax = crop_xmax + v_xmin
                original_ymax = crop_ymax + v_ymin
                
                all_defects.append({
                    "class_id": int(row['class']),
                    "class_name": c_name,
                    "confidence": round(float(row['confidence']), 2),
                    "variety_parent": var['class_name'],
                    "box": [
                        round(original_xmin, 2),
                        round(original_ymin, 2),
                        round(original_xmax, 2),
                        round(original_ymax, 2)
                    ]
                })

            if has_defect:
                defective_fruit_count += 1

        # กรองกล่องตำหนิที่ซ้อนทับกัน
        defects = filter_duplicate_boxes(all_defects, iou_threshold=0.3)

        # คำนวณจำนวนผลไม้
        total_fruits = len(varieties)
        total_good_fruits = max(0, total_fruits - defective_fruit_count)

        return {
            "status": "success",
            "varieties": varieties,
            "defects": defects,
            "total_varieties": total_fruits,
            "total_defects": defective_fruit_count, # จำนวนผลไม้ที่มีตำหนิ
            "total_good_fruits": total_good_fruits  # จำนวนผลไม้สมบูรณ์
        }

    except Exception as e:
        print(f"Error processing image: {e}")
        raise HTTPException(status_code=500, detail=str(e))

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)