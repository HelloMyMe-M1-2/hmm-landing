# HMM · 오늘날씨,뭐입지

Production: https://hmm-landing.vercel.app/

저장 API: https://hmm-waitlist-ieonxeun.vercel.app/ (Vercel `hmm-af3e` 팀의 `hmm-waitlist-ieonxeun` 프로젝트). 기존 랜딩 배포 계정과 저장 서버 계정이 달라 브라우저가 별도 API를 호출하며, CORS는 랜딩·로컬 테스트·서버의 Vercel 주소에만 허용합니다.

히어로와 하단의 카카오 버튼은 출시 알림 이메일 신청 팝업을 엽니다. 정식 카카오 가입이나 메일 발송은 포함하지 않습니다.

## 저장 및 보유 기간

- Vercel 저장 서버에서 Upstash Redis `hmm-launch-waitlist`의 비공개 DB(도쿄 지역, 무료 플랜)에 저장합니다. 브라우저에는 DB 토큰을 전달하지 않습니다.
- `hmm:signup:*`: 소문자로 정규화한 이메일, 서버 신청 시각(UTC), UTM 6종, 버튼 위치(`hero`/`bottom`), 동의 문안 버전·시각, 방문 ID.
- `hmm:visit:*`: 페이지 열기마다 새 방문 ID, UTM, 화면이 실제 보인 누적 시간, 위치별 클릭 횟수. 쿠키나 지속 식별자는 사용하지 않습니다. 이메일과 Meta로 자동 전송하지 않습니다.
- 신청·방문 기록은 생성 후 90일 TTL로 자동 만료합니다. 재제출·하트비트로 만료 기간을 연장하지 않습니다. 중복 신청은 Redis SET NX로 막으며 원래 UTM과 버튼 위치를 유지합니다.
- 초 단위 시간은 화면 표시 시간의 근사치입니다. 실제로 읽었는지 알 수 없으며 브라우저 강제 종료·네트워크 단절로 마지막 전송이 유실될 수 있습니다. 1·3·5초 및 이후 5초마다 전송하고 숨김·이탈 시 최종 전송합니다. 보고서 시간은 정수 초로 내림합니다.
- 남용 방지용 IP HMAC은 60초 뒤 만료합니다. 원래 IP는 애플리케이션 DB에 저장하지 않습니다. 호스팅 제공자 로그는 별도 정책을 따릅니다.
- 운영자의 DB 접근으로 정규화 이메일의 SHA-256 키를 삭제하면 철회 요청을 처리할 수 있습니다. 사용자별 기록을 외부나 공개 저장소에 내보내지 마세요.

## 배포 및 운영

랜딩은 이 저장소의 `main` 반영으로 기존 Vercel Git 연동이 배포합니다. 빌드는 `npm run build`, 출력 디렉터리는 `dist`입니다.

저장 서버는 같은 `api/`, `lib/` 코드를 사용합니다. 별도 배포 디렉터리에 `api/`, `lib/`, `package.json`, `public/index.html`을 복사하고, `vercel.json`은 `{"framework":null,"outputDirectory":"public","regions":["hnd1"]}`로 지정합니다. 공식 Vercel CLI로 `hmm-af3e/hmm-waitlist-ieonxeun`에 배포했습니다. 이 저장소의 API 변경은 별도 저장 서버에도 배포해야 하며 `main` 푸시가 저장 서버를 갱신하지는 않습니다.

저장 서버의 Production·Development는 Marketplace를 통해 `hmm-launch-waitlist`에 연결되어 있습니다. 브라우저에는 키를 보내지 않습니다. 저장소 연결이 해제되거나 저장에 실패하면 API는 503을 반환하고 완료 화면을 표시하지 않습니다.

DB 연결은 `.env.example`의 이름이나 Marketplace 별칭 `KV_REST_API_URL`, `KV_REST_API_TOKEN`을 사용합니다. 운영자의 로컬 보고서 실행용 `.env.local`은 Vercel에서 Development 환경변수를 안전하게 내려받아 사용하고 소스에 포함하지 마세요.

## 로컬 검증

```sh
npm test
npm run build
npm run dev
```

http://localhost:4173 를 엽니다. 실제 저장 테스트 시 `.env.local`을 설정하고 `node --env-file=.env.local scripts/dev.mjs`로 실행합니다. 브라우저는 지정된 운영 API를 호출합니다. 테스트 시 `utm_source=codex_qa`를 붙이고 실제 개인정보를 넣지 마세요. 서버 단위 테스트는 메모리 스텁을 사용합니다.

## 광고 보고서

운영자의 로컬 `.env.local`에 DB 연결을 설정한 뒤:

```sh
npm run report
```

이메일을 출력하지 않고 UTM source/medium/campaign/content별 페이지 방문 수, 평균 표시 시간, 1·3·5초 도달 수, 히어로/하단 클릭 수·신청 수를 JSON으로 출력합니다. 재방문은 새 방문으로 집계되며 고유 방문자 지표는 아닙니다. 저장되지 않은 이벤트는 보고서에서 누락될 수 있습니다. UTM은 광고 링크에 반드시 넣으세요:

https://hmm-landing.vercel.app/?utm_source=instagram&utm_medium=paid_social&utm_campaign=launch_test&utm_content=creative_a

Meta 픽셀 `1171611725503455`(HMM Landing, m1_2_hmm)를 연결했습니다. 방문자가 광고 측정을 허용한 뒤에만 SDK를 로드합니다. 거부해도 이메일 신청과 자체 집계는 이용할 수 있습니다. 선택은 90일간 브라우저에 저장하고 하단 광고 측정 설정에서 변경합니다. 이메일 자동 매칭과 자동 이벤트 수집을 끄고 명시한 이벤트만 전송합니다.

운영 API 검증: `node --env-file=.env.local scripts/verify-live.mjs`는 예약 예시 이메일로 저장·중복·UTM·위치·90일 TTL·초 단위 체류 기록을 확인한 뒤 생성한 테스트 기록을 삭제합니다.

## 메타 픽셀 이벤트

| 이벤트 | 발생 조건 |
|---|---|
| PageView | 광고 측정 허용 후 페이지당 1회 |
| HMMHeroClick / HMMBottomClick | 해당 위치의 신청 버튼 클릭 |
| HMMFormStart | 팝업을 연 뒤 처음 이메일을 입력할 때. 값은 전송하지 않음 |
| Lead | 새 이메일의 서버 저장이 성공한 경우만. 중복·실패 제외 |
| HMMEngaged1s / HMMEngaged3s / HMMEngaged5s | 허용 이후 화면이 실제 보인 누적 시간 기준, 페이지당 각 1회 |

Meta에는 정해진 이벤트 이름과 버튼 위치·구간 초만 보냅니다. 자동 고급 매칭은 메타 설정에서 꺼 두었고 `autoConfig=false`로 자동 폼·버튼 정보 수집을 차단합니다. CAPI는 설정하지 않았습니다.

메타 체류 지표는 허용 이후부터, 자체 보고서는 페이지 진입부터 측정하므로 수치가 다를 수 있습니다. 광고 차단·미동의·브라우저 제한 때문에 Meta와 DB의 신청 수가 일치하지 않을 수 있습니다. 광고 관리자 귀속 결과는 광고를 거쳐 들어온 방문과 해당 계정의 기여 설정을 따릅니다.

광고 링크의 URL 매개변수 예시(광고 관리자 URL parameters 입력란):

```text
utm_source={{site_source_name}}&utm_medium=paid_social&utm_campaign={{campaign.id}}&utm_term={{adset.id}}&utm_content={{ad.id}}
```

픽셀 기본 이벤트 확인: [HMM Landing 이벤트 관리자](https://eventsmanager.facebook.com/events_manager2/list/dataset/1171611725503455/overview?business_id=1417167990190907). 테스트 이벤트에서 방문·체류·버튼·저장 성공 후 Lead를 확인합니다.
