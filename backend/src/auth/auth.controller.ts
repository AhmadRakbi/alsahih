import { Body, Controller, Get, Post } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { LogoutDto } from './dto/logout.dto';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Public()
  @Post('refresh')
  refresh(@Body() dto: RefreshTokenDto) {
    return this.authService.refresh(dto.refreshToken);
  }

  @Post('logout')
  logout(@CurrentUser() user: { sub: string; sessionId: string }, @Body() dto: LogoutDto) {
    return this.authService.logout(user.sub, user.sessionId, dto.allDevices ?? false);
  }

  @Get('me')
  me(@CurrentUser() user: { sub: string; username: string; roles: string[] }) {
    return this.authService.me(user.sub);
  }

  @Get('sessions')
  sessions(@CurrentUser() user: { sub: string; sessionId: string }) {
    return this.authService.listSessions(user.sub, user.sessionId);
  }
}
