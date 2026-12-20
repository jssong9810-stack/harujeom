// 백엔드 연결 설정
// 비워 두면 이 브라우저에만 저장되는 로컬 모드로 동작합니다.
// 둘이 공유하려면 README의 순서대로 Supabase를 만들고 아래 두 값을 채우세요.
// anon key는 브라우저에 공개되는 키입니다. 비밀번호는 앱 안에서 확인하지만,
// 링크와 키를 아는 사람이 데이터에 접근할 가능성을 완전히 막지는 못합니다.
window.HARUJEOM_CONFIG = {
  supabaseUrl: "https://mpmibsppnewsklgtvoow.supabase.co",
  supabaseAnonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1wbWlic3BwbmV3c2tsZ3R2b293Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc3NjcwODEsImV4cCI6MjExMzM0MzA4MX0.7lSbu3J9bxb1OQkDSyF-IDDHz_6DOcDa66Fk0OLzUPQ",
  stateId: "main"       // 둘만 쓰는 공간 식별자. 바꾸면 별도 공간이 됩니다.
};
