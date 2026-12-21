# 2022–2026 신촌캠퍼스 대학요람

[연세대 대학요람](https://www.yonsei.ac.kr/sc/274/subview.do)의 연도별 각 대학별 교과과정과 [2026년 개설교과목 개요](https://www.yonsei.ac.kr/bbs/sc/61/1012669/download.do#page=285)를 사용합니다. 교양 표의 기초, 11개 영역, RC교육, 자율선택을 모두 포함합니다. 표의 같은 과목이 다른 영역이나 연도에 반복되는 경우 각각 셉니다.

| 교양 표 원문 | 교양 영역별 항목 | 학정번호별 항목 |
|---|---:|---:|
| [2022](https://www.yonsei.ac.kr/bbs/sc/61/982033/download.do#page=397) | 345 | 4,079 |
| [2023](https://www.yonsei.ac.kr/bbs/sc/61/982035/download.do#page=398) | 356 | 4,246 |
| [2024](https://www.yonsei.ac.kr/bbs/sc/61/982037/download.do#page=403) | 362 | 4,203 |
| [2025](https://www.yonsei.ac.kr/bbs/sc/61/982039/download.do#page=412) | 337 | 4,345 |
| [2026](https://www.yonsei.ac.kr/bbs/sc/61/1013218/download.do#page=196) | 338 | 4,765 |

두 색인은 일부 중복됩니다. 교양 표 1,738건, 연도와 학정번호 조합 21,638건이며 서로 다른 학정번호는 5,268개입니다. 학정번호가 생략된 표도 있으므로 각 학기 실제 개설 강좌와 분반 전체를 보장하지 않습니다. 자료 추출 오류나 개편에 따른 차이가 있을 수 있습니다. 화면에 연결한 페이지 번호는 PDF 뷰어 기준입니다. 교양 과목명과 학정번호가 같은 해 교양 자료에서 연결될 때만 교양 검색 결과에 후보를 표시합니다. 인정 영역과 전공 인정은 학적별로 확인해야 합니다.

재생성하려면 프로젝트의 tmp/pdfs 아래에 각 대학별 교과과정을 yonsei2022.pdf부터 yonsei2025.pdf, yonsei26.pdf로 두고 2026년 개설교과목 개요를 yonsei26-courses.pdf로 둡니다. 원본 변경 시 같은 폴더의 pages연도.json, gen연도.json, overview2026.json 캐시를 비우고 pdfplumber와 pypdfium2가 설치된 Python에서 python scripts/schools/yonsei/history.py를 실행합니다. 생성 파일은 lib/schools/yonsei/data/history.json입니다. 성적표 원본은 이 과정에 사용하지 않습니다.

# 학과 교과과정 보충 자료

2026년 12월 16일에 확인한 공개 자료를 기준으로 신촌캠퍼스의 225개 과목을 정리했습니다. 수강 직전 [연세포탈](https://portal.yonsei.ac.kr/ui/)의 수강편람조회에서 연도, 학기와 캠퍼스를 지정해 시간, 장소, 선수 조건과 수강 제한을 확인하세요.

## 자료별 범위

- EEE4110은 [인공지능융합대학 AI융합심화전공 안내](https://computing.yonsei.ac.kr/sub3_1.php)의 명칭을 우선하며 이전 명칭인 지능제어로도 검색할 수 있습니다.
- [2026학년도 대학요람 전기전자공학부 84~85쪽](https://www.yonsei.ac.kr/bbs/sc/61/1013218/download.do#page=86)과 [학부의 명칭 변경 안내](https://ee.yonsei.ac.kr/ee/community/academic_notice.do?articleNo=461833&attachNo=202325&mode=download)로 학정번호, 과목명, 권장 학기와 P/NP 표기를 대조했습니다. 14개 과목은 이전 이름도 연결했습니다. 성적표에 적힌 이름은 유지합니다.
- [첨단컴퓨팅학부 및 첨단융합공학부 128~133쪽](https://www.yonsei.ac.kr/bbs/sc/61/1013218/download.do#page=130)에서 정규학기와 번호, 학점이 있는 98개 과목을 추가했습니다. 3·4학년 공통 과목은 최초 권장 학년 기준입니다.
- [학부대학 전공·교양 교차인정 195~196쪽](https://www.yonsei.ac.kr/bbs/sc/61/1013218/download.do#page=197)에서 31개 과목을 추가했습니다. 교차인정은 해당 전공 등 적용 조건과 학생당 최대 2과목, 6학점 제한이 있습니다. 교양 영역은 승인 여부에 따라 직접 선택하며 총학점은 중복 합산하지 않습니다.
- [기존 전기전자공학부 교과과정표](https://ee.yonsei.ac.kr/_res/ee/etc/full_course_220916.pdf)에서 가져온 나머지 39개 항목은 해당 연도 기준입니다. 졸업요건 판정은 다른 학과와 같은 연도별 요람 기준을 씁니다.

## 추가와 검증

과목 본문은 lib/schools/yonsei/data/catalog.json에, 과목별 근거는 lib/schools/yonsei/data/sources.json에 학정번호로 연결합니다. page는 PDF 뷰어에서의 쪽 번호이며 본문보다 2쪽 큽니다. offered는 교육과정상 권장 학기입니다. review가 설정된 과목은 관심 분야 정렬과 수동 추가에 쓸 수 있고 자동 계획에서는 제외됩니다. 계획에 수동으로 넣으면 총학점과 단위는 통과를 가정한 예상치로 계산됩니다.

추가한 과목은 전공 인정 목록에 자동 편입하지 않습니다. 학번별 근거를 검토한 뒤 졸업 규칙을 별도로 수정합니다. 과목명을 바꾸면 [모델 입력 갱신 절차](model.md)에 따라 벡터를 다시 계산하고 pnpm test, pnpm e2e, pnpm build:static을 실행하세요.

## 교양 영역과 개설 기록

대학교양 학정번호의 앞 세 글자(YCD 문학과 예술, YCE 인간과 역사, YCF 언어와 표현, YCG 가치와 윤리, YCH 국가와 사회공동체, YCI 지역사회와 세계, YCJ 논리와 수리, YCK 자연과 우주, YCL 생명과 환경, YCS 정보와 기술)는 2022–2026 요람 교양 표에서 영역마다 하나로 정해져 있어, 같은 이름이 여러 영역에 실린 과목도 학정번호로 영역을 정합니다. 2022년 이전 수강 과목은 2022 요람 교양 표로 분류합니다.
## 2027-1학기 개설 예정 자료

과목 탐색과 시간표는 제공받은 GROW·공간대관 HTML에서 가져온 1,458과목 2,299분반을 사용합니다. `node scripts/spring-2027.mjs "원본.html"`로 lib/schools/yonsei/data/spring-2027.json을 다시 생성합니다. 대관 링크는 저장하지 않습니다. 전기전자 및 교양(EEE, YC, UC)의 담당 교수 이름은 제공된 시간표에서 확인되는 경우에만 spring-instructors.json에 분반별로 기록합니다.

학점과 고정 교시가 확인되고 캠퍼스 또는 온라인 여부가 명확한 분반 중 출처가 불일치하는 항목을 제외한 1,340분반을 자동 배정에 사용합니다. 일반 동영상은 시간 충돌에서 제외하고 중복수강불가 시간과 실습은 포함합니다. 공지와 직접 가져온 자료가 같은 학정번호의 예정 분반보다 우선합니다. 학번별 졸업요건과 과거 이수 내역은 기존 대학요람을 유지합니다.
