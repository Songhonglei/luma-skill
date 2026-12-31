package com.iflytek.skillhub.service;

import com.iflytek.skillhub.auth.exception.AuthFlowException;
import com.iflytek.skillhub.auth.local.LocalAccountInvitationService;
import com.iflytek.skillhub.auth.local.LocalAuthService;
import com.iflytek.skillhub.auth.settings.LocalAuthSettingsService;
import com.iflytek.skillhub.dto.InviteMemberRequest;
import com.iflytek.skillhub.dto.MemberInvitationBatch;
import com.iflytek.skillhub.dto.MemberInvitationBatch.InvitationOutcome;
import com.iflytek.skillhub.dto.MemberInvitationBatch.MemberInvitationResult;
import com.iflytek.skillhub.repository.AdminMemberQueryRepository;
import jakarta.validation.Validator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.TransactionException;

@Service
public class AdminInvitationBatchService {
    private final AdminMemberQueryRepository queries;
    private final LocalAccountInvitationService invitations;
    private final LocalAuthSettingsService settings;
    private final Validator validator;

    public AdminInvitationBatchService(AdminMemberQueryRepository queries, LocalAccountInvitationService invitations,
                                       LocalAuthSettingsService settings, Validator validator) {
        this.queries = queries;
        this.invitations = invitations;
        this.settings = settings;
        this.validator = validator;
    }

    public List<MemberInvitationResult> preview(MemberInvitationBatch batch) {
        settings.requirePasswordLogin();
        var valid = new HashSet<String>();
        var rows = batch.emails().stream().map(raw -> {
            String email = raw.strip().toLowerCase(Locale.ROOT);
            if (!LocalAuthService.isValidEmail(email) || !validator.validate(new InviteMemberRequest(email)).isEmpty()) {
                return new MemberInvitationResult(email, InvitationOutcome.INVALID);
            }
            return new MemberInvitationResult(email,
                    valid.add(email) ? InvitationOutcome.READY : InvitationOutcome.DUPLICATE);
        }).toList();
        var existing = queries.existingAddresses(valid);
        return rows.stream().map(row -> row.outcome() == InvitationOutcome.READY && existing.containsKey(row.email())
                ? new MemberInvitationResult(row.email(), existing.get(row.email())) : row).toList();
    }

    /** Each eligible row commits independently. A transport retry cannot replace a committed link. */
    public List<MemberInvitationResult> create(MemberInvitationBatch batch, String actor) {
        return preview(batch).stream().map(row -> {
            if (row.outcome() != InvitationOutcome.READY) return row;
            try {
                return invitations.createIfAbsent(row.email(), actor)
                        .map(invite -> new MemberInvitationResult(row.email(), InvitationOutcome.CREATED,
                                invite.token(), invite.expiresAt()))
                        .orElseGet(() -> new MemberInvitationResult(row.email(), InvitationOutcome.INVITED));
            } catch (AuthFlowException ex) {
                return new MemberInvitationResult(row.email(), ex.getStatus() == HttpStatus.CONFLICT
                        ? InvitationOutcome.EXISTING : InvitationOutcome.FAILED);
            } catch (DataAccessException | TransactionException ex) {
                return new MemberInvitationResult(row.email(), InvitationOutcome.FAILED);
            }
        }).toList();
    }
}
