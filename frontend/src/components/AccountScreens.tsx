import { AccountScreenShell, type AccountScreenProps } from './AccountScreenShell';
import { NicknameForm } from './NicknameForm';
import { PasswordChangeForm, WithdrawalForm } from './AccountSecurityForms';

export function NicknameScreenPhone(props: AccountScreenProps) {
  return <AccountScreenShell {...props} title="닉네임 변경" signedOutText="로그인하면 닉네임을 바꿀 수 있어요">{(info) => <NicknameForm key={info.id} current={info.nickname} />}</AccountScreenShell>;
}
export function PasswordScreenPhone(props: AccountScreenProps) {
  return <AccountScreenShell {...props} title="비밀번호 변경" signedOutText="로그인하면 비밀번호를 바꿀 수 있어요">{(info) => <PasswordChangeForm key={`password-${info.id}`} />}</AccountScreenShell>;
}
export function WithdrawalScreenPhone(props: AccountScreenProps) {
  return <AccountScreenShell {...props} title="회원 탈퇴" signedOutText="로그인하면 회원 탈퇴를 할 수 있어요">{(info) => <WithdrawalForm key={`withdrawal-${info.id}`} />}</AccountScreenShell>;
}
