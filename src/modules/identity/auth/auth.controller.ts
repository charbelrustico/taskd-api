import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import {
  BAD_REQUEST_RESPONSE,
  CONFLICT_RESPONSE,
  FORBIDDEN_RESPONSE,
  INTERNAL_ERROR_RESPONSE,
  LOCKED_RESPONSE,
  UNAUTHORIZED_RESPONSE,
} from '../../../common/errors/error-response.dto';
import { SESSION_COOKIE_NAME, SESSION_IDLE_MS } from './auth.constants';
import { AuthService } from './auth.service';
import {
  CurrentSessionId,
  CurrentUser,
} from './decorators/current-session.decorator';
import { AuthResponseDto } from './dto/auth-response.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { SessionGuard } from './guards/session.guard';
import type { PublicUser } from './types/registration';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  @ApiOperation({ summary: 'Créer un compte et ouvrir une session' })
  @ApiCreatedResponse({ type: AuthResponseDto })
  @ApiResponse(BAD_REQUEST_RESPONSE)
  @ApiResponse(CONFLICT_RESPONSE)
  @ApiResponse(INTERNAL_ERROR_RESPONSE)
  async register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ user: PublicUser }> {
    const result = await this.auth.register(dto);

    this.setSessionCookie(response, result.session.token);

    return { user: result.user };
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Se connecter avec email et mot de passe' })
  @ApiOkResponse({ type: AuthResponseDto })
  @ApiResponse(BAD_REQUEST_RESPONSE)
  @ApiResponse(UNAUTHORIZED_RESPONSE)
  @ApiResponse(FORBIDDEN_RESPONSE)
  @ApiResponse(LOCKED_RESPONSE)
  @ApiResponse(INTERNAL_ERROR_RESPONSE)
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ user: PublicUser }> {
    const result = await this.auth.login(dto);

    this.setSessionCookie(response, result.session.token);

    return { user: result.user };
  }

  @Get('me')
  @UseGuards(SessionGuard)
  @ApiOperation({ summary: 'Lire la session courante' })
  @ApiCookieAuth(SESSION_COOKIE_NAME)
  @ApiOkResponse({ type: AuthResponseDto })
  @ApiResponse(UNAUTHORIZED_RESPONSE)
  @ApiResponse(FORBIDDEN_RESPONSE)
  @ApiResponse(INTERNAL_ERROR_RESPONSE)
  getCurrentUser(@CurrentUser() user: PublicUser): { user: PublicUser } {
    return { user };
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(SessionGuard)
  @ApiOperation({ summary: 'Fermer la session courante' })
  @ApiCookieAuth(SESSION_COOKIE_NAME)
  @ApiNoContentResponse({ description: 'Session fermée' })
  @ApiResponse(UNAUTHORIZED_RESPONSE)
  @ApiResponse(FORBIDDEN_RESPONSE)
  @ApiResponse(INTERNAL_ERROR_RESPONSE)
  async logout(
    @CurrentSessionId() sessionId: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.auth.logout(sessionId);
    response.clearCookie(SESSION_COOKIE_NAME, {
      ...this.cookieOptions(),
    });
  }

  private setSessionCookie(response: Response, token: string): void {
    response.cookie(SESSION_COOKIE_NAME, token, {
      ...this.cookieOptions(),
      maxAge: SESSION_IDLE_MS,
    });
  }

  private cookieOptions(): {
    httpOnly: boolean;
    sameSite: 'lax';
    secure: boolean;
    path: string;
  } {
    return {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
    };
  }
}
