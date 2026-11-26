import rasterio
import numpy as np
from rasterio.enums import Resampling

input_path = "data/ETOPO_2022_v1_30s_N90W180_surface.tif"
output_path = "data/etopo_720x360.bin"

# GeoTIFF 열기
with rasterio.open(input_path) as src:

    print("원본 크기: ", src.width, "x", src.height)

    # 720 x 360으로 축소해서 읽기
    elevation = src.read(1, out_shape=(360,720), resampling=Resampling.average)

    # Float32 형식으로 변환
    elevation = elevation.astype(np.float32)

    print("축소 크기:", elevation.shape)
    print("최저 고도:", np.nanmin(elevation))
    print("최고 고도:", np.nanmax(elevation))

    # 바이너리 파일 저장
    elevation.tofile(output_path)

print("전처리 완료")
