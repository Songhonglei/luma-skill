import { useMutation } from '@tanstack/react-query'
import { UserPlus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { adminApi } from '@/api/client'
import { CopyButton } from '@/shared/components/copy-button'
import { withBasePath } from '@/shared/lib/base-path'
import { Button } from '@/shared/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/ui/dialog'
import { Input } from '@/shared/ui/input'
import { Label } from '@/shared/ui/label'

export function MemberInvitation() {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState('')
  const invitation = useMutation({ mutationFn: (address: string) => adminApi.inviteMember(address) })
  const link = invitation.data
    ? new URL(withBasePath(`/register#invitation=${encodeURIComponent(invitation.data.token)}`), window.location.origin).href
    : ''

  function changeOpen(next: boolean) {
    if (invitation.isPending) return
    setOpen(next)
    setEmail('')
    invitation.reset()
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    invitation.mutate(email.trim())
  }

  return (
    <>
      <Button variant="outline" onClick={() => changeOpen(true)}>
        <UserPlus className="size-4" aria-hidden="true" />
        {t('adminUsers.inviteMember')}
      </Button>
      <Dialog open={open} onOpenChange={changeOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('adminUsers.inviteMember')}</DialogTitle>
            <DialogDescription>{t(link ? 'adminUsers.inviteShareHelp' : 'adminUsers.inviteEmailHelp')}</DialogDescription>
          </DialogHeader>
          {link ? (
            <>
              <div className="flex items-center gap-2">
                <Input value={link} readOnly aria-label={t('adminUsers.inviteLink')} onFocus={(event) => event.target.select()} />
                <CopyButton text={link} ariaLabel={t('adminUsers.copyInviteLink')} />
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => changeOpen(false)}>{t('registry.close')}</Button>
              </DialogFooter>
            </>
          ) : (
            <form className="space-y-4" onSubmit={submit}>
              <div className="space-y-2">
                <Label htmlFor="member-invitation-email">{t('adminUsers.inviteEmail')}</Label>
                <Input id="member-invitation-email" type="email" value={email} maxLength={254}
                  onChange={(event) => setEmail(event.target.value)} disabled={invitation.isPending} required />
                {invitation.error && <p role="alert" className="text-sm text-destructive">{invitation.error.message}</p>}
              </div>
              <DialogFooter>
                <Button type="submit" disabled={invitation.isPending}>{t('adminUsers.createInviteLink')}</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
