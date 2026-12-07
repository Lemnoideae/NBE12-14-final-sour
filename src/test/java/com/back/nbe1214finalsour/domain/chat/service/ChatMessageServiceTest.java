package com.back.nbe1214finalsour.domain.chat.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

import com.back.nbe1214finalsour.domain.alliance.entity.Alliance;
import com.back.nbe1214finalsour.domain.chat.relay.ChatMessagePublisher;
import com.back.nbe1214finalsour.domain.chat.repository.AllianceChatRoomRepository;
import com.back.nbe1214finalsour.domain.chat.repository.ChatMessageRepository;
import com.back.nbe1214finalsour.domain.chat.repository.ChatRoomRepository;
import com.back.nbe1214finalsour.domain.forbiddenword.service.ForbiddenWordFilter;
import com.back.nbe1214finalsour.domain.university.repository.UniversityCache;
import com.back.nbe1214finalsour.domain.university.repository.UniversityRepository;
import com.back.nbe1214finalsour.domain.user.entity.User;
import com.back.nbe1214finalsour.domain.user.entity.UserStatus;
import com.back.nbe1214finalsour.domain.user.repository.UserRepository;
import com.back.nbe1214finalsour.global.exception.BusinessException;
import com.back.nbe1214finalsour.global.exception.ErrorCode;
import com.back.nbe1214finalsour.global.security.AuthUser;
import com.back.nbe1214finalsour.global.security.Role;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.transaction.support.TransactionTemplate;

@ExtendWith(MockitoExtension.class)
class ChatMessageServiceTest {
    @Mock UserRepository users;
    @Mock UniversityCache cache;
    @Mock UniversityRepository universities;
    @Mock ChatMessageRepository messages;
    @Mock ChatMessagePublisher publisher;
    @Mock StringRedisTemplate redis;
    @Mock TransactionTemplate transaction;
    @Mock ChatRoomRepository rooms;
    @Mock AllianceChatRoomRepository allianceRooms;
    @Mock AllianceChatMembership membership;
    @Mock User user;
    @Mock Alliance alliance;

    private ChatMessageService service;
    private final AuthUser auth = new AuthUser(1L, 2L, null, Role.USER);

    @BeforeEach
    void setUp() {
        service = new ChatMessageService(users, cache, universities, ForbiddenWordFilter.fromWords(List.of("욕")),
                messages, publisher, redis, transaction, rooms, allianceRooms, membership);
        given(users.findById(1L)).willReturn(Optional.of(user));
        given(user.getStatus()).willReturn(UserStatus.ACTIVE);
    }

    @Test
    void universityMaskedOverflowDoesNotConsumeRateLimitOrSave() {
        assertOverflow(() -> service.sendToUniversity(auth, "욕".repeat(200)));
    }

    @Test
    void allianceMaskedOverflowDoesNotConsumeRateLimitOrSave() {
        given(membership.requireCurrent(auth)).willReturn(alliance);
        assertOverflow(() -> service.sendToAlliance(auth, "욕".repeat(200)));
        verify(membership).requireCurrent(auth);
    }

    private void assertOverflow(Runnable action) {
        assertThatThrownBy(action::run).isInstanceOfSatisfying(BusinessException.class,
                error -> assertThat(error.getErrorCode()).isEqualTo(ErrorCode.CHAT_INVALID_CONTENT));
        verify(redis, never()).opsForValue();
        verify(messages, never()).save(any());
    }
}
