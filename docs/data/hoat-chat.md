# Kho hoạt chất mặc định (docs/DECISIONS.md #338)

Nguồn: 3 tệp danh mục 500 hoạt chất phổ biến (HC001–HC500) do dược sĩ duyệt, chủ dự án gửi 11/12/2026. Đã làm sạch: bỏ ký tự LaTeX, gộp biến thể theo đường dùng (ví dụ "Triamcinolon acetonid (mũi)" vào "Triamcinolon acetonid"), loại HC254 (thuốc phối hợp 3 thành phần, không phải hoạt chất đơn).

- **Mã ATC không bắt buộc**: giấy phép dùng mã ATC của WHO trong sản phẩm thương mại chưa xác minh. Ô trống = chưa có mã. HC495 (Oresol, sai định dạng) và Vilanterol (trùng mã Formoterol, nghi sai) để trống.
- Khi nạp vào công ty: mục trùng hoạt chất đã có (so tên/tên khác, bỏ hậu tố muối) chỉ được ĐIỀN phần còn thiếu (ATC, nhóm, tên khác), không đổi tên/mã cũ.
- Tệp `packages/core/src/reference-catalog/active-ingredient-seed.data.ts` sinh từ bảng này.

Có 496 hoạt chất.

| Tên | Tên khác | Mã ATC | Nhóm dị ứng chéo |
| :--- | :--- | :--- | :--- |
| Acarbose |  | A10BF01 |  |
| Aceclofenac |  | M01AB16 | NSAID – dẫn xuất acid acetic |
| Acenocoumarol |  | B01AA07 | Chống đông kháng vitamin K (coumarin) |
| Acetylcystein | NAC | R05CB01 |  |
| Acid ascorbic | Vitamin C | A11GA01 |  |
| Acid clavulanic | Clavulanate | J01CR02 | Chất ức chế beta-lactamase |
| Acid folic | Vitamin B9 | B03BB01 |  |
| Acid fusidic | Fusidic acid | D06AX01 |  |
| Acid valproic | Natri valproat | N03AG01 |  |
| Acitretin |  | D05BB02 | Retinoid |
| Acyclovir | Aciclovir | J05AB01 |  |
| Adalimumab |  | L04AB04 | Ức chế TNF-alpha |
| Adapalen |  | D10AD03 | Retinoid |
| Adrenalin | Epinephrine | C01CA24 | Cường giao cảm |
| Albendazol |  | P02CA03 | Benzimidazol |
| Albumin người | Human albumin | B05AA01 |  |
| Alendronat | Alendronic acid | M05BA04 | Bisphosphonat |
| Alfacalcidol | 1α-hydroxycholecalciferol | A11CC03 |  |
| Alfuzosin |  | G04CA01 | Chẹn alpha-1 |
| Alimemazin | Trimeprazine | R06AD01 | Phenothiazin |
| Allopurinol |  | M04AA01 |  |
| Alogliptin |  | A10BH04 | Ức chế DPP-4 (gliptin) |
| Alprazolam |  | N05BA12 | Benzodiazepin |
| Alverin citrat |  | A03AX08 |  |
| Ambroxol |  | R05CB06 |  |
| Amikacin |  | J01GB06 | Aminoglycosid |
| Aminophyllin |  | R03DA05 | Xanthin (methylxanthin) |
| Amiodaron |  | C01BD01 | Chế phẩm chứa iod |
| Amitriptylin |  | N06AA09 | Chống trầm cảm ba vòng |
| Amlodipin |  | C08CA01 | Chẹn kênh calci – dihydropyridin |
| Amoxicillin |  | J01CA04 | Penicillin |
| Amphotericin B |  | J02AA01 | Kháng nấm polyen |
| Ampicillin |  | J01CA01 | Penicillin |
| Apixaban |  | B01AF02 | Chống đông đường uống tác dụng trực tiếp (DOAC) |
| Aripiprazol |  | N05AX12 | Chống loạn thần không điển hình |
| Articain |  | N01BB08 | Thuốc tê nhóm amid |
| Aspirin | Acid acetylsalicylic | N02BA01 | NSAID – salicylat |
| Atorvastatin |  | C10AA05 | Statin (ức chế HMG-CoA reductase) |
| Atropin sulfat |  | A03BA01 | Kháng cholinergic |
| Azathioprin |  | L04AX01 |  |
| Azelaic acid |  | D10AX03 |  |
| Azelastin |  | R01AC03 | Kháng histamin H1 thế hệ 2 |
| Azithromycin |  | J01FA10 | Macrolid |
| Aztreonam |  | J01DF01 | Monobactam |
| Baclofen |  | M03BX01 |  |
| Bambuterol |  | R03CC12 | Đồng vận beta-2 |
| Beclometason dipropionat |  | R03BA01 | Corticosteroid (glucocorticoid) |
| Benserazid |  | N04BA02 |  |
| Benzathine benzylpenicillin | Penicillin G chậm | J01CE08 | Penicillin |
| Benzbromaron |  | M04AB03 |  |
| Benzoyl peroxid | BPO | D10AE01 |  |
| Benzydamin |  | A01AD02 |  |
| Betahistin |  | N07CA01 |  |
| Betahistin mesilat |  | N07CA01 |  |
| Betamethason |  | H02AB01 | Corticosteroid (glucocorticoid) |
| Betaxolol |  | S01ED02 | Chẹn beta |
| Bilastin |  | R06AX29 | Kháng histamin H1 thế hệ 2 |
| Bimatoprost |  | S01EE03 | Chất tương tự prostaglandin |
| Biphenyl dimethyl dicarboxylat | BDD | A05BA08 |  |
| Bisacodyl |  | A06AB02 |  |
| Bismuth subsalicylat |  | A02BX05 | NSAID – salicylat |
| Bisoprolol |  | C07AB07 | Chẹn beta |
| Brimonidin |  | S01EA05 | Đồng vận alpha-2 |
| Brinzolamid |  | S01EC04 | Sulfonamid không kháng khuẩn |
| Bromazepam |  | N05BA08 | Benzodiazepin |
| Bromhexin |  | R05CB02 |  |
| Bromocriptin |  | G02CB01 | Dẫn xuất ergot |
| Budesonid |  | R03BA02 | Corticosteroid (glucocorticoid) |
| Bupivacain |  | N01BB01 | Thuốc tê nhóm amid |
| Buspiron |  | N05BE01 |  |
| Butamirate |  | R05DB13 |  |
| Cabergolin |  | G02CB03 | Dẫn xuất ergot |
| Calci carbonat | Calcium carbonate | A12AA04 |  |
| Calci clorid | Calcium chloride | B05XA07 |  |
| Calci gluconat | Calcium gluconate | A12AA03 |  |
| Calcipotriol | Calcipotriene | D05AX02 | Chất tương tự vitamin D |
| Calcitriol | 1, 25-dihydroxycholecalciferol | A11CC04 |  |
| Canagliflozin |  | A10BK02 | Ức chế SGLT2 (gliflozin) |
| Candesartan |  | C09CA06 | Đối kháng thụ thể angiotensin II (ARB) |
| Captopril |  | C09AA01 | Ức chế men chuyển (ACEI) |
| Carbamazepin |  | N03AF01 |  |
| Carbidopa |  | N04BA02 |  |
| Carbocistein |  | R05CB03 |  |
| Carboxymethylcellulose | CMC, Carmellose | S01XA20 |  |
| Carvedilol |  | C07AG02 | Chẹn beta |
| Caspofungin |  | J02AX04 | Echinocandin |
| Cefaclor |  | J01DC04 | Cephalosporin thế hệ 2 |
| Cefadroxil |  | J01DB05 | Cephalosporin thế hệ 1 |
| Cefazolin |  | J01DB04 | Cephalosporin thế hệ 1 |
| Cefdinir |  | J01DD15 | Cephalosporin thế hệ 3 |
| Cefepim |  | J01DE01 | Cephalosporin thế hệ 4 |
| Cefixim |  | J01DD08 | Cephalosporin thế hệ 3 |
| Cefoperazon |  | J01DD12 | Cephalosporin thế hệ 3 |
| Cefotaxim |  | J01DD01 | Cephalosporin thế hệ 3 |
| Cefpodoxim |  | J01DD13 | Cephalosporin thế hệ 3 |
| Cefprozil |  | J01DC10 | Cephalosporin thế hệ 2 |
| Ceftarolin |  | J01DI02 | Cephalosporin thế hệ 5 |
| Ceftazidim |  | J01DD02 | Cephalosporin thế hệ 3 |
| Ceftriaxon |  | J01DD04 | Cephalosporin thế hệ 3 |
| Cefuroxim |  | J01DC02 | Cephalosporin thế hệ 2 |
| Celecoxib |  | M01AH01 | Sulfonamid không kháng khuẩn |
| Cephalexin | Cefalexin | J01DB01 | Cephalosporin thế hệ 1 |
| Cetirizin |  | R06AE07 | Kháng histamin H1 thế hệ 2 |
| Chlorhexidin |  | A01AB03 |  |
| Chlorpheniramin |  | R06AB04 | Kháng histamin H1 thế hệ 1 |
| Chlorpromazin |  | N05AA01 | Phenothiazin |
| Cholecalciferol | Vitamin D3 | A11CC05 |  |
| Chondroitin sulfat |  | M01AX25 |  |
| Ciclesonid |  | R03BA08 | Corticosteroid (glucocorticoid) |
| Ciclopirox |  | D01AE14 |  |
| Cilostazol |  | B01AC23 |  |
| Cimetidin |  | A02BA01 | Kháng histamin H2 |
| Cineol | Eucalyptol | R05CA13 |  |
| Cinnarizin |  | N07CA02 |  |
| Ciprofloxacin |  | J01MA02 | Fluoroquinolon |
| Citalopram |  | N06AB04 | Ức chế tái hấp thu chọn lọc serotonin (SSRI) |
| Citicolin |  | N06BX06 |  |
| Clarithromycin |  | J01FA09 | Macrolid |
| Clindamycin |  | J01FF01 | Lincosamid |
| Clobetasol propionat |  | D07AD01 | Corticosteroid (glucocorticoid) |
| Clomifen citrat | Clomiphene | G03GB02 |  |
| Clonazepam |  | N03AE01 | Benzodiazepin |
| Clopidogrel |  | B01AC04 | Thienopyridin |
| Clotrimazol |  | D01AC01 | Kháng nấm azol |
| Codein |  | R05DA04 | Opioid tự nhiên |
| Colchicin |  | M04AC01 |  |
| Colistin | Colistimethate natri | J01XB01 | Polymyxin |
| Cyanocobalamin | Vitamin B12 | B03BA01 |  |
| Cyclosporin | Ciclosporin | L04AD01 | Ức chế calcineurin |
| Cyproteron acetat |  | G03HA01 | Progestogen |
| Dabigatran |  | B01AE07 | Chống đông đường uống tác dụng trực tiếp (DOAC) |
| Daclatasvir |  | J05AP07 |  |
| Dapagliflozin |  | A10BK01 | Ức chế SGLT2 (gliflozin) |
| Dapoxetin |  | G04BX14 | Ức chế tái hấp thu chọn lọc serotonin (SSRI) |
| Darbepoetin alfa |  | B03XA02 |  |
| Denosumab |  | M05BX04 |  |
| Desloratadin |  | R06AX27 | Kháng histamin H1 thế hệ 2 |
| Desmopressin | DDAVP | H01BA02 |  |
| Dexamethason |  | H02AB02 | Corticosteroid (glucocorticoid) |
| Dexlansoprazol |  | A02BC06 | Ức chế bơm proton (PPI) |
| Dextromethorphan |  | R05DA09 |  |
| Diacerein |  | M01AX21 |  |
| Diazepam |  | N05BA01 | Benzodiazepin |
| Diclofenac |  | M01AB05 | NSAID – dẫn xuất acid acetic |
| Dienogest |  | G03DB08 | Progestogen |
| Digoxin |  | C01AA05 | Glycosid trợ tim |
| Diltiazem |  | C08DB01 | Chẹn kênh calci – không phải dihydropyridin |
| Diosmectit | Smectite | A07BC05 |  |
| Diphenhydramin |  | R06AA02 | Kháng histamin H1 thế hệ 1 |
| Dobutamin |  | C01CA07 | Cường giao cảm |
| Domperidon |  | A03FA03 |  |
| Donepezil |  | N06DA02 | Ức chế cholinesterase |
| Dopamin |  | C01CA04 | Cường giao cảm |
| Dorzolamid |  | S01EC03 | Sulfonamid không kháng khuẩn |
| Doxazosin |  | C02CA04 | Chẹn alpha-1 |
| Doxycyclin |  | J01AA02 | Tetracyclin |
| Drotaverin |  | A03AD02 |  |
| Dulaglutid |  | A10BJ05 | Đồng vận thụ thể GLP-1 |
| Duloxetin |  | N06AX21 | Ức chế tái hấp thu serotonin – noradrenalin (SNRI) |
| Dutasterid |  | G04CB02 | Ức chế 5-alpha reductase |
| Dydrogesteron |  | G03DB01 | Progestogen |
| Ebastin |  | R06AX22 | Kháng histamin H1 thế hệ 2 |
| Econazol |  | G01AF05 | Kháng nấm azol |
| Edoxaban |  | B01AF03 | Chống đông đường uống tác dụng trực tiếp (DOAC) |
| Empagliflozin |  | A10BK03 | Ức chế SGLT2 (gliflozin) |
| Enalapril |  | C09AA02 | Ức chế men chuyển (ACEI) |
| Enoxaparin | LMWH | B01AB05 | Heparin (kể cả trọng lượng phân tử thấp) |
| Entecavir | ETV | J05AF10 |  |
| Eperison |  | M03BX09 |  |
| Epoetin alfa | Erythropoietin (EPO) | B03XA01 |  |
| Erdostein |  | R05CB15 |  |
| Ergocalciferol | Vitamin D2 | A11CC01 |  |
| Ertapenem |  | J01DH03 | Carbapenem |
| Erythromycin |  | J01FA01 | Macrolid |
| Escitalopram |  | N06AB10 | Ức chế tái hấp thu chọn lọc serotonin (SSRI) |
| Esomeprazol |  | A02BC05 | Ức chế bơm proton (PPI) |
| Estradiol | Oestradiol | G03CA03 | Estrogen |
| Estriol | Oestriol | G03CA04 | Estrogen |
| Ethambutol | EMB | J04AK02 |  |
| Ethinylestradiol |  | G03CA01 | Estrogen |
| Etoricoxib |  | M01AH05 | NSAID – ức chế chọn lọc COX-2 (coxib) |
| Ezetimib |  | C10AX09 |  |
| Famciclovir |  | J05AB09 |  |
| Famotidin |  | A02BA03 | Kháng histamin H2 |
| Febuxostat |  | M04AA03 |  |
| Felodipin |  | C08CA02 | Chẹn kênh calci – dihydropyridin |
| Fenofibrat |  | C10AB05 | Fibrat |
| Fexofenadin |  | R06AX26 | Kháng histamin H1 thế hệ 2 |
| Filgrastim | G-CSF | L03AA02 |  |
| Finasterid |  | G04CB01 | Ức chế 5-alpha reductase |
| Fluconazol |  | J02AC01 | Kháng nấm azol |
| Flumazenil |  | V03AB25 |  |
| Flunarizin |  | N07CA03 |  |
| Fluorometholon |  | S01BA07 | Corticosteroid (glucocorticoid) |
| Fluoxetin |  | N06AB03 | Ức chế tái hấp thu chọn lọc serotonin (SSRI) |
| Fluticason |  | R03BA05 | Corticosteroid (glucocorticoid) |
| Fluticason furoat |  | R01AD12 | Corticosteroid (glucocorticoid) |
| Fluticason propionat |  | D07AC17 | Corticosteroid (glucocorticoid) |
| Fluvoxamin |  | N06AB08 | Ức chế tái hấp thu chọn lọc serotonin (SSRI) |
| Formoterol |  | R03AC13 | Đồng vận beta-2 |
| Fosfomycin |  | J01XX01 |  |
| Furosemid |  | C03CA01 | Sulfonamid không kháng khuẩn |
| Gabapentin |  | N03AX12 | Gabapentinoid |
| Gentamicin |  | J01GB03 | Aminoglycosid |
| Ginkgo biloba | Cao bạch quả | N06DX02 |  |
| Gliclazid |  | A10BB09 | Sulfonylurea |
| Glimepirid |  | A10BB12 | Sulfonylurea |
| Glucosamin sulfat |  | M01AX05 | Dị ứng hải sản có vỏ |
| Glucose | Dextrose | B05BA03 |  |
| Glycerol | Glycerin | A06AX01 |  |
| Glycopyrronium | Glycopyrrolate | R03BB06 | Kháng cholinergic |
| Granisetron |  | A04AA02 | Đối kháng thụ thể 5-HT3 (setron) |
| Guaifenesin |  | R05CA03 |  |
| Haloperidol |  | N05AD01 | Butyrophenon |
| Heparin natri | Unfractionated heparin | B01AB01 | Heparin (kể cả trọng lượng phân tử thấp) |
| Hydrochlorothiazid | HCTZ | C03AA03 | Sulfonamid không kháng khuẩn |
| Hydrocortison |  | H02AB09 | Corticosteroid (glucocorticoid) |
| Hydrocortison butyrat |  | D07AB02 | Corticosteroid (glucocorticoid) |
| Hydroquinon |  | D11AX11 |  |
| Hydroxychloroquin | HCQ | P01BA02 | 4-aminoquinolin |
| Hydroxypropyl methylcellulose | HPMC, Hypromellose | S01XA20 |  |
| Hydroxyzin |  | N05BB01 | Kháng histamin H1 thế hệ 1 |
| Hyoscin butylbromid | Scopolamine butylbromide | A03BB01 | Kháng cholinergic |
| Ibandronat | Ibandronic acid | M05BA06 | Bisphosphonat |
| Ibuprofen |  | M01AE01 | NSAID – dẫn xuất acid propionic |
| Imipenem |  | J01DH51 | Carbapenem |
| Imiquimod |  | D06BB10 |  |
| Indacaterol |  | R03AC18 | Đồng vận beta-2 |
| Indapamid |  | C03BA11 | Sulfonamid không kháng khuẩn |
| Indomethacin |  | M01AB01 | NSAID – dẫn xuất acid acetic |
| Insulin aspart |  | A10AB05 | Insulin |
| Insulin degludec |  | A10AE06 | Insulin |
| Insulin detemir |  | A10AE05 | Insulin |
| Insulin glargin |  | A10AE04 | Insulin |
| Insulin human (30/70) | Insulin người hỗn hợp | A10AD01 | Insulin |
| Insulin lispro |  | A10AB04 | Insulin |
| Ipratropium |  | R03BB01 | Kháng cholinergic |
| Irbesartan |  | C09CA04 | Đối kháng thụ thể angiotensin II (ARB) |
| Isoniazid | INH | J04AC01 |  |
| Isosorbid dinitrat | ISDN | C01DA08 | Nitrat hữu cơ |
| Isosorbid mononitrat |  | C01DA14 | Nitrat hữu cơ |
| Isotretinoin | 13-cis-retinoic acid | D10BA01 | Retinoid |
| Itoprid |  | A03FA07 |  |
| Itraconazol |  | J02AC02 | Kháng nấm azol |
| Ivabradin |  | C01EB17 |  |
| Ivermectin |  | P02CF01 |  |
| Kali clorid | Potassium chloride (KCl) | B05XA01 |  |
| Kẽm gluconat | Zinc gluconate | A12CB02 |  |
| Ketoconazol |  | D01AC08 | Kháng nấm azol |
| Ketoprofen |  | M01AE03 | NSAID – dẫn xuất acid propionic |
| Ketorolac tromethamin |  | S01BC05 | NSAID – dẫn xuất acid acetic |
| Ketotifen |  | R06AX17 | Kháng histamin H1 thế hệ 1 |
| L-Ornithin L-Aspartat | LOLA | A05BA06 |  |
| Lactulose |  | A06AD11 |  |
| Lamivudin | 3TC | J05AF05 |  |
| Lamotrigin |  | N03AX09 |  |
| Lansoprazol |  | A02BC03 | Ức chế bơm proton (PPI) |
| Latanoprost |  | S01EE01 | Chất tương tự prostaglandin |
| Leflunomid |  | L04AA13 |  |
| Lercanidipin |  | C08CA13 | Chẹn kênh calci – dihydropyridin |
| Letrozol |  | L02BG04 |  |
| Levetiracetam |  | N03AX14 |  |
| Levocetirizin |  | R06AE09 | Kháng histamin H1 thế hệ 2 |
| Levodopa | L-Dopa | N04BA01 |  |
| Levodropropizin |  | R05DB27 |  |
| Levofloxacin |  | J01MA12 | Fluoroquinolon |
| Levonorgestrel |  | G03AC03 | Progestogen |
| Levothyroxin | L-Thyroxine | H03AA01 |  |
| Lidocain | Lignocaine | N01BB02 | Thuốc tê nhóm amid |
| Linagliptin |  | A10BH05 | Ức chế DPP-4 (gliptin) |
| Linezolid |  | J01XX08 | Oxazolidinon |
| Liraglutid |  | A10BJ02 | Đồng vận thụ thể GLP-1 |
| Lisinopril |  | C09AA03 | Ức chế men chuyển (ACEI) |
| Loperamid |  | A07DA03 |  |
| Loratadin |  | R06AX13 | Kháng histamin H1 thế hệ 2 |
| Lorazepam |  | N05BA06 | Benzodiazepin |
| Lornoxicam |  | M01AC05 | NSAID – oxicam |
| Losartan |  | C09CA01 | Đối kháng thụ thể angiotensin II (ARB) |
| Loteprednol etabonate |  | S01BA14 | Corticosteroid (glucocorticoid) |
| Macrogol | Polyethylene glycol (PEG) | A06AD15 |  |
| Magnesi hydroxyd | Magnesium hydroxide | A02AA04 |  |
| Magnesi lactat |  | A12CC06 |  |
| Magnesi sulfat | Magnesium sulfate | B05XA05 |  |
| Mannitol |  | B05BC01 |  |
| Mebendazol |  | P02CA01 | Benzimidazol |
| Mebeverin |  | A03AA04 |  |
| Mecobalamin | Methylcobalamin (Vit B12) | B03BA05 |  |
| Medroxyprogesteron acetat | DMPA | G03DA02 | Progestogen |
| Mefenamic acid |  | M01AG01 | NSAID – fenamat |
| Meloxicam |  | M01AC06 | NSAID – oxicam |
| Memantin |  | N06DX01 |  |
| Mepivacain |  | N01BB03 | Thuốc tê nhóm amid |
| Meropenem |  | J01DH02 | Carbapenem |
| Mesalazin | 5-ASA | A07EC02 | NSAID – salicylat |
| Metformin |  | A10BA02 |  |
| Methocarbamol |  | M03BA03 |  |
| Methotrexat | MTX | L04AX03 |  |
| Methylergometrin |  | G02AB01 | Dẫn xuất ergot |
| Methylprednisolon |  | H02AB04 | Corticosteroid (glucocorticoid) |
| Metoclopramid |  | A03FA01 |  |
| Metoprolol |  | C07AB02 | Chẹn beta |
| Metronidazol |  | J01XD01 | Nitroimidazol |
| Miconazol |  | G01AF04 | Kháng nấm azol |
| Midazolam |  | N05CD08 | Benzodiazepin |
| Minocyclin |  | J01AA08 | Tetracyclin |
| Mirabegron |  | G04BD12 | Đồng vận beta-3 |
| Mirtazapin |  | N06AX11 |  |
| Misoprostol |  | A02BB01 | Prostaglandin |
| Mometason furoat |  | R01AD09 | Corticosteroid (glucocorticoid) |
| Montelukast |  | R03DC03 |  |
| Mosaprid |  | A03FA09 |  |
| Moxifloxacin |  | J01MA14 | Fluoroquinolon |
| Mupirocin |  | D06AX09 |  |
| Mycophenolat mofetil | MMF | L04AA06 |  |
| Nabumeton |  | M01AX01 | NSAID – không phải acid |
| Naloxon |  | V03AB15 |  |
| Naphazolin |  | R01AA08 | Cường giao cảm |
| Naproxen |  | M01AE02 | NSAID – dẫn xuất acid propionic |
| Natamycin | Pimaricin | S01AA10 | Kháng nấm polyen |
| Natri bicarbonat | Sodium bicarbonate | B05XA02 |  |
| Natri clorid | Sodium chloride | B05BB01 |  |
| Natri hyaluronat | Sodium hyaluronate | S01KA01 |  |
| Natri picosulfat |  | A06AB08 |  |
| Nebivolol |  | C07AB12 | Chẹn beta |
| Nefopam |  | N02BG06 |  |
| Nepafenac |  | S01BC10 | NSAID – dẫn xuất acid acetic |
| Netilmicin |  | J01GB07 | Aminoglycosid |
| Nhôm hydroxyd | Aluminium hydroxide | A02AB01 |  |
| Nicardipin |  | C08CA04 | Chẹn kênh calci – dihydropyridin |
| Nifedipin |  | C08CA05 | Chẹn kênh calci – dihydropyridin |
| Nitrofurantoin |  | J01XE01 |  |
| Nitroglycerin | Glyceryl trinitrat | C01DA02 | Nitrat hữu cơ |
| Noradrenalin | Norepinephrine | C01CA03 | Cường giao cảm |
| Norethisteron | Norethindrone | G03DC02 | Progestogen |
| Norfloxacin |  | J01MA06 | Fluoroquinolon |
| Nystatin |  | G01AA01 | Kháng nấm polyen |
| Octreotid |  | H01CB02 | Chất tương tự somatostatin |
| Ofloxacin |  | J01MA01 | Fluoroquinolon |
| Olanzapin |  | N05AH03 | Chống loạn thần không điển hình |
| Olodaterol |  | R03AC19 | Đồng vận beta-2 |
| Omeprazol |  | A02BC01 | Ức chế bơm proton (PPI) |
| Ondansetron |  | A04AA01 | Đối kháng thụ thể 5-HT3 (setron) |
| Oresol | ORS (Oral Rehydration Salts) |  |  |
| Oseltamivir |  | J05AH02 |  |
| Oxacillin |  | J01CF04 | Penicillin |
| Oxcarbazepin |  | N03AF02 |  |
| Oxybutynin |  | G04BD04 | Kháng cholinergic |
| Oxymetazolin |  | R01AA05 | Cường giao cảm |
| Oxytocin |  | H01BB02 |  |
| Palonosetron |  | A04AA05 | Đối kháng thụ thể 5-HT3 (setron) |
| Pancreatin | Enzym tụy | A09AA02 | Dị ứng thịt heo |
| Pantoprazol |  | A02BC02 | Ức chế bơm proton (PPI) |
| Paracetamol | Acetaminophen, APAP | N02BE01 | Dẫn xuất para-aminophenol |
| Paroxetin |  | N06AB05 | Ức chế tái hấp thu chọn lọc serotonin (SSRI) |
| Pefloxacin |  | J01MA03 | Fluoroquinolon |
| Perindopril |  | C09AA04 | Ức chế men chuyển (ACEI) |
| Permethrin |  | P03AC04 | Pyrethroid |
| Phenazon | Antipyrine | N02BB01 | Pyrazolon |
| Phenobarbital |  | N03AA02 | Barbiturat |
| Phenytoin |  | N03AB02 | Hydantoin |
| Phospholipid thiết yếu | Essential phospholipids | A05BA01 | Dị ứng đậu nành |
| Phytomenadion | Vitamin K1 | B02BA01 |  |
| Pilocarpin |  | S01EB01 | Cường cholinergic |
| Pimecrolimus |  | D11AH02 | Ức chế calcineurin |
| Pinaverium bromid |  | A03AX04 |  |
| Pioglitazon |  | A10BG03 | Thiazolidindion (glitazon) |
| Piperacillin |  | J01CA12 | Penicillin |
| Piracetam |  | N06BX03 |  |
| Piroxicam |  | M01AC01 | NSAID – oxicam |
| Pitavastatin |  | C10AA08 | Statin (ức chế HMG-CoA reductase) |
| Podophyllotoxin |  | D06BB04 |  |
| Posaconazol |  | J02AC04 | Kháng nấm azol |
| Povidon-iod | Povidone-iodine | R02AA15 | Chế phẩm chứa iod |
| Pramipexol |  | N04BC05 | Đồng vận dopamin |
| Pravastatin |  | C10AA03 | Statin (ức chế HMG-CoA reductase) |
| Prednisolon |  | H02AB06 | Corticosteroid (glucocorticoid) |
| Pregabalin |  | N03AX16 | Gabapentinoid |
| Procaterol |  | R03CC08 | Đồng vận beta-2 |
| Progesteron | Progesterone | G03DA04 | Progestogen |
| Promethazin |  | R06AD02 | Phenothiazin |
| Propafenon |  | C01BC03 |  |
| Propranolol |  | C07AA05 | Chẹn beta |
| Propylthiouracil | PTU | H03BA02 | Kháng giáp tổng hợp (thionamid) |
| Protamin sulfat |  | V03AB14 | Dị ứng cá |
| Prucaloprid |  | A06AX05 |  |
| Pyrazinamid | PZA | J04AK01 |  |
| Pyridoxin | Vitamin B6 | A11HA02 |  |
| Quetiapin |  | N05AH04 | Chống loạn thần không điển hình |
| Rabeprazol |  | A02BC04 | Ức chế bơm proton (PPI) |
| Racecadotril |  | A07XA04 |  |
| Ramipril |  | C09AA05 | Ức chế men chuyển (ACEI) |
| Rebamipid |  | A02BX14 |  |
| Retinol | Vitamin A | A11CA01 | Retinoid |
| Rifampicin | Rifampin | J04AB02 | Rifamycin |
| Ringer lactat | Hartmann's solution | B05BB01 |  |
| Risedronat |  | M05BA07 | Bisphosphonat |
| Risperidon |  | N05AX08 | Chống loạn thần không điển hình |
| Rivaroxaban |  | B01AF01 | Chống đông đường uống tác dụng trực tiếp (DOAC) |
| Ropinirol |  | N04BC04 | Đồng vận dopamin |
| Ropivacain |  | N01BB09 | Thuốc tê nhóm amid |
| Rosuvastatin |  | C10AA07 | Statin (ức chế HMG-CoA reductase) |
| Roxithromycin |  | J01FA06 | Macrolid |
| Rupatadin |  | R06AX28 | Kháng histamin H1 thế hệ 2 |
| Saccharomyces boulardii |  | A07FA02 |  |
| Sacubitril |  | C09DX04 | Ức chế neprilysin |
| Salbutamol | Albuterol | R03AC02 | Đồng vận beta-2 |
| Salicylic acid |  | D01AE12 | NSAID – salicylat |
| Salmeterol |  | R03AC12 | Đồng vận beta-2 |
| Sắt (II) sulfat | Ferrous sulfate | B03AA07 |  |
| Sắt (III) hydroxyd polymaltose | IPC | B03AB05 |  |
| Sắt sucrose | Iron sucrose | B03AC02 |  |
| Saxagliptin |  | A10BH03 | Ức chế DPP-4 (gliptin) |
| Secnidazol |  | P01AB07 | Nitroimidazol |
| Semaglutid |  | A10BJ06 | Đồng vận thụ thể GLP-1 |
| Sertralin |  | N06AB06 | Ức chế tái hấp thu chọn lọc serotonin (SSRI) |
| Sildenafil |  | G04BE03 | Ức chế phosphodiesterase-5 (PDE5) |
| Silodosin |  | G04CA04 | Chẹn alpha-1 |
| Silver sulfadiazin | Bạc sulfadiazin | D06BA01 | Sulfonamid kháng khuẩn |
| Silymarin |  | A05BA03 |  |
| Simethicon | Dimethicone | A03AX13 |  |
| Simvastatin |  | C10AA01 | Statin (ức chế HMG-CoA reductase) |
| Sitagliptin |  | A10BH01 | Ức chế DPP-4 (gliptin) |
| Sofosbuvir |  | J05AP08 |  |
| Solifenacin |  | G04BD08 | Kháng cholinergic |
| Sorbitol |  | A06AD18 |  |
| Spectinomycin |  | J01XX04 |  |
| Spiramycin |  | J01FA02 | Macrolid |
| Spironolacton |  | C03DA01 |  |
| Sucralfat |  | A02BX02 |  |
| Sulbactam |  | J01CG01 | Chất ức chế beta-lactamase |
| Sulfamethoxazol |  | J01EE01 | Sulfonamid kháng khuẩn |
| Sulfasalazin |  | A07EC01 | Sulfonamid không kháng khuẩn |
| Sulpirid |  | N05AL01 |  |
| Tacrolimus | FK506 | D11AH01 | Ức chế calcineurin |
| Tadalafil |  | G04BE08 | Ức chế phosphodiesterase-5 (PDE5) |
| Tafluprost |  | S01EE05 | Chất tương tự prostaglandin |
| Tamsulosin |  | G04CA02 | Sulfonamid không kháng khuẩn |
| Tazobactam |  | J01CG02 | Chất ức chế beta-lactamase |
| Teicoplanin |  | J01XA02 | Glycopeptid |
| Telmisartan |  | C09CA07 | Đối kháng thụ thể angiotensin II (ARB) |
| Tenofovir alafenamid | TAF | J05AF13 |  |
| Tenofovir disoproxil fumarat | TDF | J05AF07 |  |
| Terbinafin |  | D01BA02 |  |
| Terbutalin |  | R03AC03 | Đồng vận beta-2 |
| Terlipressin |  | H01BA04 |  |
| Terpin hydrat |  | R05CA10 |  |
| Testosteron undecanoat |  | G03BA03 | Androgen |
| Tetracyclin |  | J01AA07 | Tetracyclin |
| Than hoạt tính | Activated charcoal | A07BA01 |  |
| Theophyllin |  | R03DA04 | Xanthin (methylxanthin) |
| Thiamazol | Methimazole | H03BB02 | Kháng giáp tổng hợp (thionamid) |
| Thiamin | Vitamin B1 | A11DA01 |  |
| Thiocolchicosid |  | M03BX05 |  |
| Ticagrelor |  | B01AC24 |  |
| Tigecyclin |  | J01AA12 | Glycylcyclin |
| Timolol |  | S01ED01 | Chẹn beta |
| Tinidazol |  | J01XD02 | Nitroimidazol |
| Tiotropium |  | R03BB04 | Kháng cholinergic |
| Tizanidin |  | M03BX02 | Đồng vận alpha-2 |
| Tobramycin |  | J01GB01 | Aminoglycosid |
| Tocopherol | Vitamin E | A11HA03 |  |
| Tolperison |  | M03BX04 |  |
| Tolterodin |  | G04BD07 | Kháng cholinergic |
| Topiramat |  | N03AX11 | Sulfonamid không kháng khuẩn |
| Tramadol |  | N02AX02 | Opioid tổng hợp |
| Tranexamic acid |  | B02AA02 |  |
| Travoprost |  | S01EE04 | Chất tương tự prostaglandin |
| Trazodon |  | N06AX05 |  |
| Tretinoin | All-trans retinoic acid | D10AD01 | Retinoid |
| Triamcinolon acetonid |  | D07AB09 | Corticosteroid (glucocorticoid) |
| Trihexyphenidyl | Artane | N04AA01 | Kháng cholinergic |
| Trimebutin |  | A03AA05 |  |
| Trimetazidin |  | C01EB15 |  |
| Trimethoprim |  | J01EA01 |  |
| Tropicamid |  | S01FA06 | Kháng cholinergic |
| Tulobuterol |  | R03CC11 | Đồng vận beta-2 |
| Tyrothricin |  | R02AB02 |  |
| Umeclidinium |  | R03BB07 | Kháng cholinergic |
| Urea | Carbamide | D02AE01 |  |
| Ursodeoxycholic acid | UDCA | A05AA02 |  |
| Valacyclovir |  | J05AB11 |  |
| Valsartan |  | C09CA03 | Đối kháng thụ thể angiotensin II (ARB) |
| Vancomycin |  | J01XA01 | Glycopeptid |
| Vardenafil |  | G04BE09 | Ức chế phosphodiesterase-5 (PDE5) |
| Velpatasvir |  | J05AP55 |  |
| Venlafaxin |  | N06AX16 | Ức chế tái hấp thu serotonin – noradrenalin (SNRI) |
| Verapamil |  | C08DA01 | Chẹn kênh calci – không phải dihydropyridin |
| Vilanterol |  |  | Đồng vận beta-2 |
| Vildagliptin |  | A10BH02 | Ức chế DPP-4 (gliptin) |
| Vonoprazan |  | A02BC08 | Chẹn acid cạnh tranh kali (P-CAB) |
| Voriconazol |  | J02AC03 | Kháng nấm azol |
| Warfarin |  | B01AA03 | Chống đông kháng vitamin K (coumarin) |
| Xylometazolin |  | R01AA07 | Cường giao cảm |
| Zoledronic acid | Zoledronate | M05BA08 | Bisphosphonat |
| Zolpidem |  | N05CF02 | Thuốc ngủ không benzodiazepin (nhóm Z) |
| Zopiclon |  | N05CF01 | Thuốc ngủ không benzodiazepin (nhóm Z) |
