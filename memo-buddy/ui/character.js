// 복주머니 캐릭터. 표정과 입은 조상 요소의 data-state로 바뀐다 (character.css).
function pouch() {
  const holder = document.createElement('span');
  holder.className = 'pouch';
  holder.innerHTML = `
<svg viewBox="0 0 104 112" aria-hidden="true">
  <ellipse class="ground" cx="52" cy="107" rx="25" ry="3.5"/>
  <g class="float">
    <g class="top-closed">
      <path class="cloth-dark" d="M37 42C35 33 30 27 26 19c7 3 11-3 17 1 4-7 14-7 18 0 6-4 10 2 17-1-4 8-9 14-11 23Q52 49 37 42Z"/>
      <path class="fold" d="M45 39c-1-6-2-10-3-14M52 40V22M59 39c1-6 2-10 3-14"/>
    </g>
    <path class="cloth" d="M37 42C20 50 11 65 13 80c2 16 18 23 39 23s37-7 39-23c2-15-7-30-24-38-9 4-21 4-30 0Z"/>
    <path class="shine" d="M24 72c1-8 5-14 11-18"/>
    <g class="top-open">
      <path class="cloth-dark" d="M22 49C22 41 19 34 18 27h68c-1 7-4 14-4 22Q52 62 22 49Z"/>
      <ellipse class="rim" cx="52" cy="27" rx="35" ry="10"/>
      <ellipse class="inside" cx="52" cy="28" rx="29" ry="6.5"/>
    </g>
    <g class="cord cord-closed">
      <path d="M36 42q16 7 32 0"/>
      <g class="tassels"><path d="M67 43c8 1 12 6 12 13M67 43c4 4 5 9 3 15"/><path class="tuft" d="M79 56v8M70 58v8"/></g>
    </g>
    <g class="cord cord-open">
      <path d="M22 49q30 13 60 0"/>
      <g class="tassels"><path d="M82 49c5 3 7 7 6 12"/><path class="tuft" d="M88 61v8"/></g>
    </g>
    <g class="face">
      <ellipse class="cheek" cx="32" cy="83" rx="5" ry="3"/><ellipse class="cheek" cx="72" cy="83" rx="5" ry="3"/>
      <g class="eyes-open"><ellipse cx="41" cy="75" rx="3.6" ry="4.8"/><ellipse cx="63" cy="75" rx="3.6" ry="4.8"/><circle class="glint" cx="42.3" cy="73" r="1.3"/><circle class="glint" cx="64.3" cy="73" r="1.3"/></g>
      <path class="line eyes-happy" d="M36 76q5-7 10 0M58 76q5-7 10 0"/>
      <path class="line brows-worried" d="M36 67l8-3M68 67l-8-3"/>
      <path class="line mouth-smile" d="M47 84q5 5 10 0"/>
      <path class="line mouth-worried" d="M47 87q5-5 10 0"/>
    </g>
  </g>
</svg>`;
  return holder;
}
