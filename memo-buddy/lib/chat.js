// Raymo가 가끔 건네는 말. 앱 안에 있는 문장만 쓰고 Claude는 부르지 않는다.
const GAPS = { some: 75, often: 35 }; // 평균 몇 분마다 말을 걸지

const HELLO = {
  morning: ['Hello! 좋은 아침이에요. 오늘도 옆에 떠 있을게요.', 'Hello! 물 한 잔 마시고 천천히 시작해요.', 'Good morning! 오늘은 제일 쉬운 일부터 해볼까요?'],
  day: ['Hello! 오늘도 옆에 떠 있을게요.', 'Hello! 기억할 게 생기면 저한테 던져주세요.', 'Hello! 오늘도 잘 부탁해요.'],
  evening: ['Hello! 늦은 시간까지 고생이 많아요.', 'Hello! 오늘 남은 일은 가볍게 해요.'],
};

const LINES = [
  // 힘이 되는 말
  { text: '지금 속도도 충분히 좋아요.' },
  { text: '한 번에 하나씩만 해도 돼요.' },
  { text: '잘하고 있어요. 진짜로요.' },
  { text: '어려운 일은 작게 잘라서 첫 조각만 해봐요.' },
  { text: '완벽하지 않아도 괜찮아요. 일단 초안부터요.' },
  { text: '안 풀리면 잠깐 두고 와도 돼요. 도망 안 가요.' },
  { text: '오늘 하나라도 끝냈다면 좋은 날이에요.' },
  { text: '모르는 걸 물어보는 것도 실력이에요.' },
  { text: '실수해도 괜찮아요. 고치면 돼요.' },
  { text: '급해 보여도 숨 한 번 쉴 시간은 있어요.' },
  { text: '5분만 해보자, 하고 시작하면 의외로 쭉 가요.' },
  { text: 'You got this!' },
  { text: 'One thing at a time.' },
  { text: '저는 늘 당신 편이에요. 가오리지만요.' },
  // 쉬어가기
  { text: '어깨가 귀까지 올라가 있진 않나요? 툭 내려봐요.' },
  { text: '물 마실 시간이에요. 저는 이미 물속이고요.' },
  { text: '창밖을 20초만 보고 와요. 눈이 좋아할 거예요.' },
  { text: '기지개 한 번 쭉! 저처럼 납작하게요.' },
  { text: '잠깐 일어나서 몇 걸음 걷고 와요.' },
  { text: '손목도 한 바퀴 돌려줘요.' },
  // 실없는 말
  { text: '저는 지금 아무 생각이 없어요. 꽤 좋아요.' },
  { text: '이 표정, 웃고 있는 거예요.' },
  { text: '가오리는 뼈가 물렁뼈예요. 그래서 유연하죠.' },
  { text: '떠다니는 것도 일이에요. 저도 근무 중이에요.' },
  { text: '심심해서 불러봤어요. 계속하세요.' },
  { text: '머릿속이 복잡하면 저한테 적어두고 잊어버려요.' },
  // 때에 맞는 말
  { text: '월요일이네요. 오늘은 살살 가요.', day: 1 },
  { text: '월요일을 버티는 중이라면 이미 대단해요.', day: 1 },
  { text: '수요일이에요. 벌써 한가운데까지 왔어요.', day: 3 },
  { text: '금요일이에요! 조금만 더 떠가요.', day: 5 },
  { text: '금요일 오후네요. 다음 주의 나에게 메모 하나 남겨둘까요?', day: 5, from: 14, to: 19 },
  { text: '오전에 하나만 끝내두면 오후가 편해요.', from: 8, to: 11 },
  { text: '점심 뭐 먹을지 정했어요? 중요한 안건이에요.', from: 11, to: 13 },
  { text: '점심은 꼭 챙겨 먹어요. 거르기 없기!', from: 11, to: 13 },
  { text: '졸릴 시간이죠. 저도 조금 납작해졌어요.', from: 13, to: 16 },
  { text: '오후 간식은 업무의 일부예요.', from: 14, to: 17 },
  { text: '슬슬 마무리해요. 남은 건 저한테 맡겨두고요.', from: 17, to: 19 },
  { text: '오늘도 고생 많았어요.', from: 17, to: 24 },
  { text: '아직 일하고 있어요? 내일의 나를 믿어봐요.', from: 20, to: 24 },
];
const KEEP = 20; // 최근에 한 말은 이만큼 피한다

const awake = (now) => now.getHours() >= 6;
const fits = (l, now) => {
  const h = now.getHours();
  return (l.day === undefined || l.day === now.getDay()) && h >= (l.from ?? 0) && h < (l.to ?? 24);
};
const choose = (list, random) => list[Math.floor(random() * list.length)];

function hello(now, random = Math.random) {
  const h = now.getHours();
  return choose(HELLO[h < 11 ? 'morning' : h < 18 ? 'day' : 'evening'], random);
}

// 때에 맞는 말이 묻히지 않도록 절반은 그중에서 고른다.
function line(now, recent = [], random = Math.random) {
  const fresh = LINES.filter((l) => fits(l, now) && !recent.includes(l.text));
  const timely = fresh.filter((l) => l.day !== undefined || l.from !== undefined);
  return choose(timely.length && random() < 0.5 ? timely : fresh, random).text;
}

const remember = (recent, text) => [...recent, text].slice(-KEEP);
const gap = (level, random = Math.random) => GAPS[level] * 60_000 * (0.7 + random() * 0.6);

module.exports = { GAPS, LINES, awake, hello, line, remember, gap };
