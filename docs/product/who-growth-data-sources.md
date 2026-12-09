# Nguồn dữ liệu tăng trưởng WHO (gói Nhi N2)

Chốt 09/12/2026 (`docs/DECISIONS.md` #332): dữ liệu LMS lấy từ bảng gốc của WHO, sinh bằng SCRIPT, KHÔNG tự gõ số; bác sĩ nhi đối chiếu vài mốc. Tải lại bằng script khi code (đường dẫn dưới đây đã thử tải được ngày 09/12/2026; WHO có thể đổi).

Gốc 0–5 tuổi (chuẩn 2006): `https://cdn.who.int/media/docs/default-source/child-growth/child-growth-standards/indicators/` + `{boys|girls}`:

| Chỉ số | Đường dẫn tiếp theo | Khoá bảng |
|---|---|---|
| Cân nặng/tuổi | `weight-for-age/expanded-tables/wfa-{s}-zscore-expanded-tables.xlsx` | Day 0–1856 |
| Chiều dài–cao/tuổi | `length-height-for-age/expandable-tables/lhfa-{s}-zscore-expanded-tables.xlsx` (chú ý chữ `expandable`) | Day 0–1856 |
| Vòng đầu/tuổi | `head-circumference-for-age/expanded-tables/hcfa-{s}-zscore-expanded-tables.xlsx` | Day 0–1856 |
| BMI/tuổi | `body-mass-index-for-age/expanded-tables/bfa-{s}-zscore-expanded-tables.xlsx` | Day 0–1856 |
| Cân nặng/chiều cao (2–5 tuổi) | `weight-for-length-height/expanded-tables/wfh-{s}-zscore-expanded-tables.xlsx` | Height 65–120 cm |
| Cân nặng/chiều dài (0–2 tuổi) | `weight-for-length-height/expanded-tables/wfl-{s}-zscore-expanded-table.xlsx?sfvrsn=d307434f_8` (nam) hoặc `?sfvrsn=db7b5d6b_8` (nữ); chú ý `table` số ít | Length 45–110 cm (bước 0,1) |

Gốc 5–19 tuổi (chuẩn tham chiếu 2007): `https://cdn.who.int/media/docs/default-source/child-growth/growth-reference-5-19-years/`:

| Chỉ số | Đường dẫn tiếp theo | Khoá bảng |
|---|---|---|
| BMI/tuổi | `bmi-for-age-(5-19-years)/bmi-{s}-z-who-2007-exp.xlsx` | Month 61–228 |
| Chiều cao/tuổi | `height-for-age-(5-19-years)/hfa-{s}-z-who-2007-exp.xlsx` | Month 61–228 |
| Cân nặng/tuổi (5–10 tuổi) | `weight-for-age-(5-10-years)/hfa-boys-z-who-2007-exp_0ff9c43c-8cc0-4c23-9fc6-81290675e08b.xlsx?sfvrsn=b3ca0d6f_4` và `.../hfa-girls-z-who-2007-exp_7ea58763-36a2-436d-bef0-7fcfbadd2820.xlsx?sfvrsn=6ede55a4_4` | Month 61–120 |

Bẫy: tệp cân nặng/tuổi 5–10 tuổi trên trang WHO tên bắt đầu `hfa-` nhưng nội dung đúng là cân nặng/tuổi (sheet `wfa_*`, kiểm bằng mốc M = 18,5057 kg ở tháng 61, bé trai). Trang liệt kê liên kết: `https://www.who.int/tools/child-growth-standards/standards/weight-for-length-height` và `https://www.who.int/tools/growth-reference-data-for-5to19-years/indicators/weight-for-age-5to10-years`.

Cấu trúc mọi bảng: cột 1 là khoá (Day/Month/Length/Height), rồi `L`, `M`, `S`, rồi các cột SD (SD4neg … SD4). Công thức: `Z = ((X/M)^L − 1) / (L·S)` (L = 0 thì `ln(X/M)/S`); với cân nặng/tuổi, BMI/tuổi, cân nặng/chiều dài và |Z| > 3 WHO dùng công thức hiệu chỉnh theo khoảng cách SD3–SD2. Nội suy tuyến tính khi tuổi nằm giữa hai dòng.

Mốc đối chiếu đã kiểm (09/12/2026): bé trai cân nặng/tuổi ngày 0: M = 3,3464, SD−2 = 2,459; ngày 1856: SD−2 = 14,175; vòng đầu/tuổi nam ngày 0: M = 34,4618. Dùng làm test.

Tuổi hiệu chỉnh: trẻ sinh dưới 37 tuần, trừ `(40 − tuổi thai) × 7` ngày khỏi tuổi thực, áp dụng đến 24 tháng tuổi; mốc có tuổi hiệu chỉnh âm (trước 40 tuần) không vẽ, không tính.
